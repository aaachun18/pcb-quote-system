import { Descriptions, Empty, Spin, Statistic, Typography } from 'antd';
import type { QuoteCalculation } from '../api/client';
import { formatDiscountRate, formatMoney } from '../utils/format';

interface Props {
  calculation: QuoteCalculation | null;
  loading: boolean;
  emptyText: string;
}

/** 計算明細：所有數字皆來自後端回應，前端不計算。 */
export default function CalculationDetail({ calculation, loading, emptyText }: Props) {
  if (!calculation) {
    return (
      <Spin spinning={loading}>
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />
      </Spin>
    );
  }

  return (
    <Spin spinning={loading}>
      <div style={{ display: 'flex', gap: 32, marginBottom: 24, flexWrap: 'wrap' }}>
        <Statistic
          title="總金額"
          value={calculation.total_amount}
          formatter={(v) => formatMoney(Number(v))}
          prefix="NT$"
          valueStyle={{ color: '#1677ff', fontWeight: 600 }}
        />
        <Statistic title="預計交期" value={calculation.lead_time_days} suffix="天" />
      </div>
      <Descriptions column={1} size="small" bordered labelStyle={{ width: 140 }}>
        <Descriptions.Item label="基礎單價">{formatMoney(calculation.base_unit_price)} 元/片</Descriptions.Item>
        <Descriptions.Item label="數量折扣">
          {formatDiscountRate(calculation.discount_rate)}
          <Typography.Text type="secondary">（× {calculation.discount_rate}）</Typography.Text>
        </Descriptions.Item>
        <Descriptions.Item label="折扣後單價">{formatMoney(calculation.unit_price)} 元/片</Descriptions.Item>
        <Descriptions.Item label="小計">{formatMoney(calculation.subtotal)} 元</Descriptions.Item>
        <Descriptions.Item label="急件加價（20%）">{formatMoney(calculation.rush_surcharge)} 元</Descriptions.Item>
        <Descriptions.Item label="總金額">
          <Typography.Text strong>{formatMoney(calculation.total_amount)} 元</Typography.Text>
        </Descriptions.Item>
        <Descriptions.Item label="預計交期">
          <Typography.Text strong>{calculation.lead_time_days} 天</Typography.Text>
        </Descriptions.Item>
      </Descriptions>
    </Spin>
  );
}
