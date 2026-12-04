import { Input, Modal, Typography } from 'antd';
import { useEffect, useState } from 'react';
import type { Quote } from '../api/client';
import { formatMoney } from '../utils/format';

export type ReviewAction = 'APPROVED' | 'REJECTED';

interface Props {
  quote: Quote | null;
  action: ReviewAction | null;
  submitting: boolean;
  onSubmit: (note: string) => void;
  onCancel: () => void;
}

const ACTION_TEXT: Record<ReviewAction, string> = { APPROVED: '核准', REJECTED: '退回' };

export default function ReviewModal({ quote, action, submitting, onSubmit, onCancel }: Props) {
  const [note, setNote] = useState('');

  useEffect(() => {
    if (quote) setNote('');
  }, [quote, action]);

  const open = Boolean(quote && action);
  const actionText = action ? ACTION_TEXT[action] : '';

  return (
    <Modal
      open={open}
      title={`${actionText}報價單 ${quote?.quote_no ?? ''}`}
      okText={`確認${actionText}`}
      cancelText="取消"
      okButtonProps={{ danger: action === 'REJECTED', loading: submitting }}
      onOk={() => onSubmit(note)}
      onCancel={onCancel}
      destroyOnClose
    >
      {quote && (
        <Typography.Paragraph>
          總金額 NT$ {formatMoney(quote.total_amount)} 元，數量 {formatMoney(quote.quantity)} 片，交期{' '}
          {quote.lead_time_days} 天。
        </Typography.Paragraph>
      )}
      {/* showCount 的字數以絕對定位顯示在輸入框下方、不佔高度，需預留空間以免壓到底部按鈕 */}
      <div style={{ paddingBottom: 24 }}>
        <Input.TextArea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={action === 'REJECTED' ? '請填寫退回原因（選填）' : '審核備註（選填）'}
          maxLength={255}
          showCount
          autoSize={{ minRows: 3, maxRows: 6 }}
        />
      </div>
    </Modal>
  );
}
