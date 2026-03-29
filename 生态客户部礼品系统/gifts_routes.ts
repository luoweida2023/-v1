// src/routes/gifts.ts
import { Router, Request, Response } from 'express';
import { Gift } from '../models/Gift';
import { GiftStock } from '../models/GiftStock';
import { authMiddleware, requireRole } from '../middlewares/authMiddleware';
import { BusinessError } from '../utils/errors';
import { Op } from 'sequelize';

const router = Router();

// 所有路由都需要认证
router.use(authMiddleware);

/**
 * GET /api/gifts/list
 * 获取礼品列表(所有人可见)
 */
router.get('/list', async (req: Request, res: Response) => {
  try {
    const { category, is_active, page = 1, pageSize = 20 } = req.query;

    const where: any = {};
    if (category) {
      where.category = category;
    }
    if (is_active !== undefined) {
      where.is_active = is_active === 'true';
    }

    const gifts = await Gift.findAll({
      where,
      include: [
        {
          model: GiftStock,
          as: 'stocks',
          where: {
            year: new Date().getFullYear(),
            quarter: Math.ceil((new Date().getMonth() + 1) / 3),
          },
          required: false,
        },
      ],
      order: [['created_at', 'DESC']],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
    });

    const total = await Gift.count({ where });

    res.json({
      success: true,
      data: gifts,
      pagination: {
        total,
        page: Number(page),
        pageSize: Number(pageSize),
      },
    });
  } catch (error) {
    throw error;
  }
});

/**
 * GET /api/gifts/:id
 * 获取礼品详情
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const gift = await Gift.findByPk(req.params.id, {
      include: [
        {
          model: GiftStock,
          as: 'stocks',
        },
      ],
    });

    if (!gift) {
      return res.status(404).json({
        success: false,
        message: '礼品不存在',
      });
    }

    res.json({
      success: true,
      data: gift,
    });
  } catch (error) {
    throw error;
  }
});

/**
 * POST /api/gifts/create
 * 创建礼品(仅市场管理员)
 */
router.post('/create', requireRole('market_admin'), async (req: Request, res: Response) => {
  try {
    const {
      name,
      category,
      unit_price,
      description,
      image_url,
      is_active = true,
    } = req.body;

    // 验证必填字段
    if (!name || !category || !unit_price) {
      return res.status(400).json({
        success: false,
        message: '礼品名称、类别和单价为必填项',
      });
    }

    const gift = await Gift.create({
      name,
      category,
      unit_price,
      description,
      image_url,
      is_active,
    });

    res.status(201).json({
      success: true,
      message: '礼品创建成功',
      data: gift,
    });
  } catch (error) {
    throw error;
  }
});

/**
 * PUT /api/gifts/:id
 * 更新礼品(仅市场管理员)
 */
router.put('/:id', requireRole('market_admin'), async (req: Request, res: Response) => {
  try {
    const gift = await Gift.findByPk(req.params.id);

    if (!gift) {
      return res.status(404).json({
        success: false,
        message: '礼品不存在',
      });
    }

    const {
      name,
      category,
      unit_price,
      description,
      image_url,
      is_active,
    } = req.body;

    await gift.update({
      name: name || gift.name,
      category: category || gift.category,
      unit_price: unit_price !== undefined ? unit_price : gift.unit_price,
      description: description !== undefined ? description : gift.description,
      image_url: image_url !== undefined ? image_url : gift.image_url,
      is_active: is_active !== undefined ? is_active : gift.is_active,
    });

    res.json({
      success: true,
      message: '礼品更新成功',
      data: gift,
    });
  } catch (error) {
    throw error;
  }
});

/**
 * POST /api/gifts/batch-import
 * 批量导入礼品(仅市场管理员)
 */
router.post('/batch-import', requireRole('market_admin'), async (req: Request, res: Response) => {
  try {
    const { gifts } = req.body;

    if (!Array.isArray(gifts) || gifts.length === 0) {
      return res.status(400).json({
        success: false,
        message: '请提供礼品数据数组',
      });
    }

    // 验证每个礼品的必填字段
    const errors = [];
    for (let i = 0; i < gifts.length; i++) {
      const gift = gifts[i];
      if (!gift.name || !gift.category || !gift.unit_price) {
        errors.push(`第 ${i + 1} 个礼品缺少必填字段`);
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: '数据验证失败',
        errors,
      });
    }

    // 批量创建
    const createdGifts = await Gift.bulkCreate(gifts);

    res.status(201).json({
      success: true,
      message: `成功导入 ${createdGifts.length} 个礼品`,
      data: createdGifts,
    });
  } catch (error) {
    throw error;
  }
});

/**
 * POST /api/gifts/:id/stock
 * 设置礼品库存(仅市场管理员)
 */
router.post('/:id/stock', requireRole('market_admin'), async (req: Request, res: Response) => {
  try {
    const giftId = Number(req.params.id);
    const { year, quarter, total_quota } = req.body;

    if (!year || !quarter || !total_quota) {
      return res.status(400).json({
        success: false,
        message: '年份、季度和总配额为必填项',
      });
    }

    // 检查礼品是否存在
    const gift = await Gift.findByPk(giftId);
    if (!gift) {
      return res.status(404).json({
        success: false,
        message: '礼品不存在',
      });
    }

    // 查找或创建库存记录
    const [stock, created] = await GiftStock.findOrCreate({
      where: {
        gift_id: giftId,
        year,
        quarter,
      },
      defaults: {
        gift_id: giftId,
        year,
        quarter,
        total_quota,
        used_quota: 0,
      },
    });

    if (!created) {
      // 如果已存在,更新总配额
      stock.total_quota = total_quota;
      await stock.save();
    }

    res.json({
      success: true,
      message: created ? '库存创建成功' : '库存更新成功',
      data: stock,
    });
  } catch (error) {
    throw error;
  }
});

/**
 * GET /api/gifts/categories
 * 获取礼品类别列表
 */
router.get('/meta/categories', async (req: Request, res: Response) => {
  try {
    const categories = await Gift.findAll({
      attributes: [[Gift.sequelize!.fn('DISTINCT', Gift.sequelize!.col('category')), 'category']],
      raw: true,
    });

    res.json({
      success: true,
      data: categories.map((c: any) => c.category),
    });
  } catch (error) {
    throw error;
  }
});

export default router;
