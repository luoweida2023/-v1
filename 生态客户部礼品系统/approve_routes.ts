// src/routes/approve.ts
import { Router, Request, Response } from 'express';
import { ApprovalService } from '../services/ApprovalService';
import { authMiddleware } from '../middlewares/authMiddleware';
import { BusinessError } from '../utils/errors';

const router = Router();
const approvalService = new ApprovalService();

// 所有路由都需要认证
router.use(authMiddleware);

/**
 * GET /api/approve/pending
 * 获取待审批列表
 */
router.get('/pending', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { page = 1, pageSize = 20 } = req.query;

    const result = await approvalService.getPendingApprovals(userId, {
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    res.json({
      success: true,
      data: result.data,
      pagination: {
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
      },
    });
  } catch (error) {
    throw error;
  }
});

/**
 * POST /api/approve/:id/approve
 * 审批通过
 */
router.post('/:id/approve', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const approvalId = Number(req.params.id);
    const { comment } = req.body;

    const application = await approvalService.handleApproval(approvalId, {
      approver_id: userId,
      action: 'approve',
      comment,
    });

    res.json({
      success: true,
      message: '审批通过',
      data: application,
    });
  } catch (error) {
    if (error instanceof BusinessError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    throw error;
  }
});

/**
 * POST /api/approve/:id/reject
 * 审批驳回
 */
router.post('/:id/reject', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const approvalId = Number(req.params.id);
    const { comment } = req.body;

    if (!comment || comment.trim() === '') {
      return res.status(400).json({
        success: false,
        message: '驳回必须填写原因',
      });
    }

    const application = await approvalService.handleApproval(approvalId, {
      approver_id: userId,
      action: 'reject',
      comment,
    });

    res.json({
      success: true,
      message: '审批已驳回',
      data: application,
    });
  } catch (error) {
    if (error instanceof BusinessError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    throw error;
  }
});

/**
 * GET /api/approve/history
 * 获取审批历史
 */
router.get('/history', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { startDate, endDate, page = 1, pageSize = 20 } = req.query;

    const result = await approvalService.getApprovalHistory(userId, {
      startDate,
      endDate,
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    res.json({
      success: true,
      data: result.data,
      pagination: {
        total: result.total,
      },
    });
  } catch (error) {
    throw error;
  }
});

/**
 * GET /api/approve/application/:applicationId
 * 获取某个申请的审批流
 */
router.get(
  '/application/:applicationId',
  async (req: Request, res: Response) => {
    try {
      const applicationId = Number(req.params.applicationId);

      const approvals = await approvalService.getApprovalsByApplicationId(
        applicationId
      );

      res.json({
        success: true,
        data: approvals,
      });
    } catch (error) {
      throw error;
    }
  }
);

export default router;
