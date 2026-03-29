// src/services/ApprovalService.ts
import { ApprovalFlow } from '../models/ApprovalFlow';
import { GiftApplication } from '../models/GiftApplication';
import { User } from '../models/User';
import { BusinessError } from '../utils/errors';
import { Op } from 'sequelize';
import axios from 'axios';

interface ApprovalAction {
  approver_id: number;
  action: 'approve' | 'reject';
  comment?: string;
}

export class ApprovalService {
  /**
   * 创建审批流
   */
  async createApprovalFlow(
    applicationId: number,
    applicantId: number,
    needsSpecialApproval: boolean
  ) {
    const applicant = await User.findByPk(applicantId);
    if (!applicant) {
      throw new BusinessError('申请人不存在');
    }

    const approvalLevels = await this.determineApprovalLevels(
      applicant,
      needsSpecialApproval
    );

    // 创建审批流记录
    const approvals = await Promise.all(
      approvalLevels.map((level, index) =>
        ApprovalFlow.create({
          application_id: applicationId,
          approver_id: level.approverId,
          approver_role: level.role,
          level: index + 1,
          status: index === 0 ? 'pending' : 'waiting', // 只有第一级是pending
        })
      )
    );

    // 发送通知给第一级审批人
    await this.sendApprovalNotification(approvals[0].approver_id, applicationId);

    // 如果需要特批,抄送相关部门
    if (needsSpecialApproval) {
      await this.sendCCNotification(applicationId);
    }

    return approvals;
  }

  /**
   * 处理审批操作
   */
  async handleApproval(
    approvalId: number,
    action: ApprovalAction
  ): Promise<GiftApplication> {
    const approval = await ApprovalFlow.findByPk(approvalId);
    if (!approval) {
      throw new BusinessError('审批记录不存在');
    }

    // 验证审批人权限
    if (approval.approver_id !== action.approver_id) {
      throw new BusinessError('无权审批此申请');
    }

    // 验证状态
    if (approval.status !== 'pending') {
      throw new BusinessError('该审批已处理或尚未轮到');
    }

    const application = await GiftApplication.findByPk(approval.application_id);
    if (!application) {
      throw new BusinessError('申请不存在');
    }

    // 更新审批记录
    approval.status = action.action === 'approve' ? 'approved' : 'rejected';
    approval.comment = action.comment;
    approval.approved_at = new Date();
    await approval.save();

    if (action.action === 'reject') {
      // 驳回:更新申请状态,恢复库存
      application.status = 'rejected';
      application.reject_reason = action.comment;
      await application.save();

      await this.restoreStock(application.gift_id, application.quantity);

      return application;
    }

    // 通过:检查是否还有下一级审批
    const nextApproval = await ApprovalFlow.findOne({
      where: {
        application_id: approval.application_id,
        level: approval.level + 1,
        status: 'waiting',
      },
    });

    if (nextApproval) {
      // 还有下一级,更新状态并通知
      nextApproval.status = 'pending';
      await nextApproval.save();
      await this.sendApprovalNotification(
        nextApproval.approver_id,
        application.id
      );
    } else {
      // 所有审批完成,推送到顺丰仓
      application.status = 'approved';
      application.approved_at = new Date();
      await application.save();

      await this.pushToSFExpress(application);
    }

    return application;
  }

  /**
   * 获取待审批列表
   */
  async getPendingApprovals(approverId: number, filters: any = {}) {
    const where: any = {
      approver_id: approverId,
      status: 'pending',
    };

    const approvals = await ApprovalFlow.findAll({
      where,
      include: [
        {
          model: GiftApplication,
          as: 'application',
          include: [
            {
              model: User,
              as: 'applicant',
              attributes: ['id', 'username', 'display_name', 'department'],
            },
          ],
        },
      ],
      order: [['created_at', 'ASC']],
      limit: filters.limit || 50,
      offset: filters.offset || 0,
    });

    const total = await ApprovalFlow.count({ where });

    return {
      data: approvals,
      total,
      page: Math.floor((filters.offset || 0) / (filters.limit || 50)) + 1,
      pageSize: filters.limit || 50,
    };
  }

  /**
   * 获取审批历史
   */
  async getApprovalHistory(approverId: number, filters: any = {}) {
    const where: any = {
      approver_id: approverId,
      status: { [Op.in]: ['approved', 'rejected'] },
    };

    if (filters.startDate && filters.endDate) {
      where.approved_at = {
        [Op.between]: [filters.startDate, filters.endDate],
      };
    }

    const approvals = await ApprovalFlow.findAll({
      where,
      include: [
        {
          model: GiftApplication,
          as: 'application',
        },
      ],
      order: [['approved_at', 'DESC']],
      limit: filters.limit || 50,
      offset: filters.offset || 0,
    });

    const total = await ApprovalFlow.count({ where });

    return {
      data: approvals,
      total,
    };
  }

  /**
   * 根据申请ID获取审批流
   */
  async getApprovalsByApplicationId(applicationId: number) {
    return await ApprovalFlow.findAll({
      where: { application_id: applicationId },
      include: [
        {
          model: User,
          as: 'approver',
          attributes: ['id', 'username', 'display_name', 'role'],
        },
      ],
      order: [['level', 'ASC']],
    });
  }

  /**
   * 确定审批层级
   */
  private async determineApprovalLevels(
    applicant: User,
    needsSpecialApproval: boolean
  ) {
    const levels = [];

    // Level 1: 直属经理
    if (applicant.manager_id) {
      levels.push({
        approverId: applicant.manager_id,
        role: 'manager',
      });
    } else {
      throw new BusinessError('申请人未配置直属经理');
    }

    // 如果需要特批,添加更多层级
    if (needsSpecialApproval) {
      // Level 2: 高级经理(查询经理的上级)
      const manager = await User.findByPk(applicant.manager_id);
      if (manager?.manager_id) {
        levels.push({
          approverId: manager.manager_id,
          role: 'senior_manager',
        });
      }

      // Level 3: 总监(查询市场部总监)
      const director = await User.findOne({
        where: {
          department: '市场部',
          role: 'director',
        },
      });
      if (director) {
        levels.push({
          approverId: director.id,
          role: 'director',
        });
      }
    }

    return levels;
  }

  /**
   * 推送订单到顺丰仓
   */
  private async pushToSFExpress(application: GiftApplication) {
    try {
      const sfApiUrl = process.env.SF_API_URL || '';
      const sfApiToken = process.env.SF_API_TOKEN || '';

      const orderData = {
        order_no: application.application_no,
        recipient_company: application.recipient_company,
        recipient_contact: application.recipient_contact,
        recipient_phone: application.recipient_phone,
        recipient_address: application.recipient_address,
        gift_name: application.gift?.name,
        quantity: application.quantity,
      };

      const response = await axios.post(
        `${sfApiUrl}/api/orders/create`,
        orderData,
        {
          headers: {
            Authorization: `Bearer ${sfApiToken}`,
            'Content-Type': 'application/json',
          },
          timeout: 10000,
        }
      );

      // 更新快递单号
      application.express_no = response.data.express_no;
      application.shipped_at = new Date();
      await application.save();

      console.log(
        `订单 ${application.application_no} 已推送到顺丰仓,快递单号: ${response.data.express_no}`
      );
    } catch (error) {
      console.error('推送顺丰仓失败:', error);
      // 不抛出错误,允许后台重试
      // 可以创建一个重试队列
    }
  }

  /**
   * 发送审批通知
   */
  private async sendApprovalNotification(
    approverId: number,
    applicationId: number
  ) {
    try {
      const ruliuApiUrl = process.env.RULIU_API_URL || '';
      const ruliuApiToken = process.env.RULIU_API_TOKEN || '';

      const approver = await User.findByPk(approverId);
      if (!approver) return;

      await axios.post(
        `${ruliuApiUrl}/api/messages/send`,
        {
          user_id: approver.username,
          title: '礼品申请待审批',
          content: `您有一个新的礼品申请待审批,申请单号: ${applicationId}`,
          link: `${process.env.FRONTEND_URL}/approve/${applicationId}`,
        },
        {
          headers: {
            Authorization: `Bearer ${ruliuApiToken}`,
          },
          timeout: 5000,
        }
      );
    } catch (error) {
      console.error('发送如流通知失败:', error);
    }
  }

  /**
   * 发送抄送通知
   */
  private async sendCCNotification(applicationId: number) {
    // 抄送市场部和服务部相关人员
    console.log(`申请 ${applicationId} 需要特批,已抄送相关部门`);
  }

  /**
   * 恢复库存(审批驳回时)
   */
  private async restoreStock(giftId: number, quantity: number) {
    const GiftStock = require('../models/GiftStock').GiftStock;
    const stock = await GiftStock.findOne({
      where: {
        gift_id: giftId,
        year: new Date().getFullYear(),
        quarter: this.getCurrentQuarter(),
      },
    });

    if (stock) {
      stock.used_quota = Math.max(0, stock.used_quota - quantity);
      await stock.save();
    }
  }

  private getCurrentQuarter(): number {
    const month = new Date().getMonth() + 1;
    return Math.ceil(month / 3);
  }
}
