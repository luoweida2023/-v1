// src/routes/apply.ts
import { Router, Request, Response } from 'express';
import { ApplyService } from '../services/ApplyService';
import { RuleEngine } from '../services/RuleEngine';
import { authMiddleware } from '../middlewares/authMiddleware';
import { BusinessError } from '../utils/errors';

const router = Router();
const applyService = new ApplyService();
const ruleEngine = new RuleEngine();

// 所有路由都需要认证
router.use(authMiddleware);

/**
 * POST /api/apply/create
 * 创建礼品申请
 */
router.post('/create', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;

    const application = await applyService.createApplication({
      applicant_id: userId,
      gift_id: req.body.gift_id,
      quantity: req.body.quantity,
      recipient_company: req.body.recipient_company,
      recipient_contact: req.body.recipient_contact,
      recipient_phone: req.body.recipient_phone,
      recipient_address: req.body.recipient_address,
      application_reason: req.body.application_reason,
      customer_level: req.body.customer_level,
      is_complaint: req.body.is_complaint,
    });

    res.status(201).json({
      success: true,
      message: '申请创建成功',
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
 * GET /api/apply/list
 * 获取我的申请列表
 */
router.get('/list', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { status, startDate, endDate, page = 1, pageSize = 20 } = req.query;

    const result = await applyService.getApplicationList(userId, {
      status,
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
        page: result.page,
        pageSize: result.pageSize,
      },
    });
  } catch (error) {
    throw error;
  }
});

/**
 * GET /api/apply/:id
 * 获取申请详情
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const applicationId = Number(req.params.id);

    const application = await applyService.getApplicationDetail(
      applicationId,
      userId
    );

    res.json({
      success: true,
      data: application,
    });
  } catch (error) {
    if (error instanceof BusinessError) {
      return res.status(403).json({
        success: false,
        message: error.message,
      });
    }
    throw error;
  }
});

/**
 * PUT /api/apply/:id/cancel
 * 取消申请
 */
router.put('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const applicationId = Number(req.params.id);

    const application = await applyService.cancelApplication(
      applicationId,
      userId
    );

    res.json({
      success: true,
      message: '申请已取消',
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
 * POST /api/apply/check-rules
 * 规则预检测(提交前验证)
 */
router.post('/check-rules', async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;

    const checkResult = await ruleEngine.checkRules({
      userId,
      giftId: req.body.gift_id,
      quantity: req.body.quantity,
      recipientCompany: req.body.recipient_company,
      recipientPhone: req.body.recipient_phone,
      recipientAddress: req.body.recipient_address,
      customerLevel: req.body.customer_level,
      isComplaint: req.body.is_complaint,
    });

    res.json({
      success: true,
      data: checkResult,
    });
  } catch (error) {
    throw error;
  }
});

export default router;
