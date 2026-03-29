// src/services/ApplyService.ts
import { GiftApplication } from '../models/GiftApplication';
import { GiftStock } from '../models/GiftStock';
import { Gift } from '../models/Gift';
import { User } from '../models/User';
import { RuleEngine } from './RuleEngine';
import { ApprovalService } from './ApprovalService';
import { BusinessError } from '../utils/errors';
import { Op } from 'sequelize';
import crypto from 'crypto';

interface CreateApplicationInput {
  applicant_id: number;
  gift_id: number;
  quantity: number;
  recipient_company: string;
  recipient_contact: string;
  recipient_phone: string;
  recipient_address: string;
  application_reason: string;
  customer_level?: string;
  is_complaint?: boolean;
}

export class ApplyService {
  private ruleEngine: RuleEngine;
  private approvalService: ApprovalService;

  constructor() {
    this.ruleEngine = new RuleEngine();
    this.approvalService = new ApprovalService();
  }

  /**
   * 创建礼品申请
   */
  async createApplication(data: CreateApplicationInput) {
    const { applicant_id, gift_id, quantity } = data;

    // 1. 获取用户信息
    const user = await User.findByPk(applicant_id);
    if (!user) {
      throw new BusinessError('用户不存在');
    }

    // 2. 获取礼品信息
    const gift = await Gift.findByPk(gift_id);
    if (!gift) {
      throw new BusinessError('礼品不存在');
    }

    if (!gift.is_active) {
      throw new BusinessError('该礼品已下架');
    }

    // 3. 检查库存
    const stock = await GiftStock.findOne({
      where: {
        gift_id,
        year: new Date().getFullYear(),
        quarter: this.getCurrentQuarter(),
      },
    });

    if (!stock || stock.available_quota < quantity) {
      throw new BusinessError('礼品配额不足');
    }

    // 4. 规则检测
    const ruleCheckResult = await this.ruleEngine.checkRules({
      userId: applicant_id,
      giftId: gift_id,
      quantity,
      recipientCompany: data.recipient_company,
      recipientPhone: data.recipient_phone,
      recipientAddress: data.recipient_address,
      customerLevel: data.customer_level,
      isComplaint: data.is_complaint,
    });

    if (!ruleCheckResult.allowed) {
      throw new BusinessError(
        `申请不符合规则:\n${ruleCheckResult.violations.map(v => `- ${v}`).join('\n')}`
      );
    }

    // 5. 生成申请单号和重复检测key
    const applicationNo = await this.generateApplicationNo();
    const duplicateCheckKey = this.generateDuplicateCheckKey(
      data.recipient_company,
      data.recipient_phone,
      data.recipient_address
    );

    // 6. 创建申请
    const application = await GiftApplication.create({
      application_no: applicationNo,
      applicant_id,
      gift_id,
      quantity,
      unit_price: gift.unit_price,
      total_amount: gift.unit_price * quantity,
      recipient_company: data.recipient_company,
      recipient_contact: data.recipient_contact,
      recipient_phone: data.recipient_phone,
      recipient_address: data.recipient_address,
      application_reason: data.application_reason,
      customer_level: data.customer_level,
      is_complaint: data.is_complaint || false,
      duplicate_check_key: duplicateCheckKey,
      status: 'pending',
      needs_special_approval: ruleCheckResult.needsSpecialApproval,
    });

    // 7. 扣减库存
    await this.deductStock(gift_id, quantity);

    // 8. 创建审批流
    await this.approvalService.createApprovalFlow(
      application.id,
      user.id,
      ruleCheckResult.needsSpecialApproval
    );

    return application;
  }

  /**
   * 获取申请列表
   */
  async getApplicationList(userId: number, filters: any = {}) {
    const where: any = { applicant_id: userId };

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.startDate && filters.endDate) {
      where.created_at = {
        [Op.between]: [filters.startDate, filters.endDate],
      };
    }

    const applications = await GiftApplication.findAll({
      where,
      include: [
        {
          model: Gift,
          as: 'gift',
          attributes: ['id', 'name', 'category', 'unit_price'],
        },
      ],
      order: [['created_at', 'DESC']],
      limit: filters.limit || 50,
      offset: filters.offset || 0,
    });

    const total = await GiftApplication.count({ where });

    return {
      data: applications,
      total,
      page: Math.floor((filters.offset || 0) / (filters.limit || 50)) + 1,
      pageSize: filters.limit || 50,
    };
  }

  /**
   * 获取申请详情
   */
  async getApplicationDetail(applicationId: number, userId: number) {
    const application = await GiftApplication.findOne({
      where: { id: applicationId },
      include: [
        {
          model: Gift,
          as: 'gift',
        },
        {
          model: User,
          as: 'applicant',
          attributes: ['id', 'username', 'display_name', 'department'],
        },
      ],
    });

    if (!application) {
      throw new BusinessError('申请不存在');
    }

    // 检查权限:只有申请人或审批人可以查看
    if (application.applicant_id !== userId) {
      const approvals = await this.approvalService.getApprovalsByApplicationId(
        applicationId
      );
      const isApprover = approvals.some(a => a.approver_id === userId);
      if (!isApprover) {
        throw new BusinessError('无权查看该申请');
      }
    }

    return application;
  }

  /**
   * 取消申请
   */
  async cancelApplication(applicationId: number, userId: number) {
    const application = await GiftApplication.findByPk(applicationId);

    if (!application) {
      throw new BusinessError('申请不存在');
    }

    if (application.applicant_id !== userId) {
      throw new BusinessError('只能取消自己的申请');
    }

    if (application.status !== 'pending') {
      throw new BusinessError('只能取消待审批状态的申请');
    }

    // 更新状态为已取消
    application.status = 'cancelled';
    await application.save();

    // 恢复库存
    await this.restoreStock(application.gift_id, application.quantity);

    return application;
  }

  /**
   * 生成申请单号
   * 格式: GA + 年月日时分秒 (例: GA20260328153045)
   */
  private async generateApplicationNo(): Promise<string> {
    const now = new Date();
    const datePart = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');

    return `GA${datePart}`;
  }

  /**
   * 生成重复检测key
   * 格式: MD5(公司名_手机_地址)
   */
  private generateDuplicateCheckKey(
    company: string,
    phone: string,
    address: string
  ): string {
    const normalized = `${company}_${phone}_${address}`
      .toLowerCase()
      .replace(/\s+/g, '');
    return crypto.createHash('md5').update(normalized).digest('hex');
  }

  /**
   * 扣减库存
   */
  private async deductStock(giftId: number, quantity: number): Promise<void> {
    const stock = await GiftStock.findOne({
      where: {
        gift_id: giftId,
        year: new Date().getFullYear(),
        quarter: this.getCurrentQuarter(),
      },
    });

    if (!stock) {
      throw new BusinessError('库存记录不存在');
    }

    stock.used_quota += quantity;
    await stock.save();
  }

  /**
   * 恢复库存
   */
  private async restoreStock(giftId: number, quantity: number): Promise<void> {
    const stock = await GiftStock.findOne({
      where: {
        gift_id: giftId,
        year: new Date().getFullYear(),
        quarter: this.getCurrentQuarter(),
      },
    });

    if (!stock) {
      throw new BusinessError('库存记录不存在');
    }

    stock.used_quota = Math.max(0, stock.used_quota - quantity);
    await stock.save();
  }

  /**
   * 获取当前季度
   */
  private getCurrentQuarter(): number {
    const month = new Date().getMonth() + 1;
    return Math.ceil(month / 3);
  }
}