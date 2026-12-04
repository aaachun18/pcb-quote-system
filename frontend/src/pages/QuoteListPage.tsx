import { App as AntApp, Button, Card, Segmented, Space, Table, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, type Quote, type QuoteList } from '../api/client';
import ReviewModal, { type ReviewAction } from '../components/ReviewModal';
import { useOptions } from '../hooks/useOptions';
import { STATUS_COLORS, labelOf, type QuoteStatus } from '../types/options';
import { formatDateTime, formatInteger } from '../utils/format';

type StatusFilter = 'ALL' | QuoteStatus;

const DEFAULT_PAGE_SIZE = 10;

export default function QuoteListPage() {
  const { message } = AntApp.useApp();
  const options = useOptions();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [data, setData] = useState<QuoteList | null>(null);
  const [loading, setLoading] = useState(false);

  const [reviewing, setReviewing] = useState<{ quote: Quote; action: ReviewAction } | null>(null);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(
        await api.listQuotes({
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          page,
          pageSize,
        }),
      );
    } catch (err) {
      message.error(err instanceof ApiError ? err.message : '載入報價列表失敗。');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page, pageSize, message]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReview = async (note: string) => {
    if (!reviewing) return;
    setReviewSubmitting(true);
    try {
      const updated = await api.updateStatus(reviewing.quote.id, {
        status: reviewing.action,
        review_note: note.trim() || null,
      });
      message.success(`${updated.quote_no} 已${labelOf(options.statuses, updated.status).replace('已', '')}`);
      setReviewing(null);
    } catch (err) {
      // 例如他人已先審核 → INVALID_STATUS_TRANSITION
      message.error(err instanceof ApiError ? err.message : '審核失敗，請稍後再試。');
      setReviewing(null);
    } finally {
      setReviewSubmitting(false);
      void load();
    }
  };

  const columns: ColumnsType<Quote> = [
    { title: '報價單號', dataIndex: 'quote_no', key: 'quote_no', fixed: 'left', width: 160 },
    {
      title: '建立時間',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 150,
      render: (v: string) => formatDateTime(v),
    },
    {
      title: '客戶等級',
      dataIndex: 'customer_tier',
      key: 'customer_tier',
      width: 90,
      render: (v: Quote['customer_tier']) => labelOf(options.customer_tiers, v),
    },
    {
      title: '產品類型',
      dataIndex: 'product_type',
      key: 'product_type',
      width: 110,
      render: (v: Quote['product_type']) => labelOf(options.product_types, v),
    },
    {
      title: '數量',
      dataIndex: 'quantity',
      key: 'quantity',
      align: 'right',
      width: 90,
      render: (v: number) => formatInteger(v),
    },
    {
      title: '急件',
      dataIndex: 'is_rush',
      key: 'is_rush',
      align: 'center',
      width: 70,
      render: (v: boolean) => (v ? <Tag color="volcano">是</Tag> : '否'),
    },
    {
      title: '交貨地區',
      dataIndex: 'delivery_region',
      key: 'delivery_region',
      width: 100,
      render: (v: Quote['delivery_region']) => labelOf(options.delivery_regions, v),
    },
    {
      title: '總金額',
      dataIndex: 'total_amount',
      key: 'total_amount',
      align: 'right',
      width: 120,
      render: (v: number) => <Typography.Text strong>{formatInteger(v)}</Typography.Text>,
    },
    {
      title: '交期天數',
      dataIndex: 'lead_time_days',
      key: 'lead_time_days',
      align: 'right',
      width: 90,
      render: (v: number) => `${v} 天`,
    },
    {
      title: '審核狀態',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (v: QuoteStatus, record) => {
        const tag = <Tag color={STATUS_COLORS[v]}>{labelOf(options.statuses, v)}</Tag>;
        if (!record.review_note && !record.reviewed_at) return tag;
        const tip = [
          record.reviewed_at ? `審核時間：${formatDateTime(record.reviewed_at)}` : null,
          record.review_note ? `備註：${record.review_note}` : null,
        ]
          .filter(Boolean)
          .join('\n');
        return (
          <Tooltip title={<span style={{ whiteSpace: 'pre-line' }}>{tip}</span>}>
            <span style={{ cursor: 'help' }}>{tag}</span>
          </Tooltip>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      fixed: 'right',
      width: 140,
      render: (_, record) =>
        record.status === 'PENDING' ? (
          <Space size="small">
            <Button size="small" type="primary" onClick={() => setReviewing({ quote: record, action: 'APPROVED' })}>
              核准
            </Button>
            <Button size="small" danger onClick={() => setReviewing({ quote: record, action: 'REJECTED' })}>
              退回
            </Button>
          </Space>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
  ];

  // 表格最小寬度＝各欄寬總和（目前 1220）。不可寫死更大的值：
  // 1366 視窗下表格容器約 1252 px，若 scroll.x 大於容器會產生水平捲動，
  // 固定在右側的「操作」欄會蓋住「審核狀態」欄（BUG-001）。
  const tableMinWidth = columns.reduce((sum, col) => sum + (Number(col.width) || 0), 0);

  return (
    <Card
      title="歷史報價"
      extra={
        <Segmented<StatusFilter>
          value={statusFilter}
          onChange={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
          options={[
            { label: '全部', value: 'ALL' },
            ...options.statuses.map((s) => ({ label: s.label, value: s.value })),
          ]}
        />
      }
    >
      <Table<Quote>
        rowKey="id"
        columns={columns}
        dataSource={data?.items ?? []}
        loading={loading}
        scroll={{ x: tableMinWidth }}
        pagination={{
          current: page,
          pageSize,
          total: data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50],
          showTotal: (total) => `共 ${total} 筆`,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize);
              setPage(1);
            } else {
              setPage(nextPage);
            }
          },
        }}
      />
      <ReviewModal
        quote={reviewing?.quote ?? null}
        action={reviewing?.action ?? null}
        submitting={reviewSubmitting}
        onSubmit={handleReview}
        onCancel={() => setReviewing(null)}
      />
    </Card>
  );
}
