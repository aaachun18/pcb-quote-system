import { Alert, App as AntApp, Button, Card, Col, Form, InputNumber, Result, Row, Select, Switch, Typography } from 'antd';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api, type Quote, type QuoteCalculation, type QuoteInput } from '../api/client';
import CalculationDetail from '../components/CalculationDetail';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useOptions } from '../hooks/useOptions';
import type { CustomerTier, DeliveryRegion, ProductType } from '../types/options';
import { formatMoney } from '../utils/format';

interface FormValues {
  customer_tier?: CustomerTier;
  product_type?: ProductType;
  quantity?: number | null;
  is_rush: boolean;
  delivery_region?: DeliveryRegion;
}

const INITIAL_VALUES: FormValues = {
  customer_tier: 'REGULAR',
  is_rush: false,
  delivery_region: 'TAIWAN',
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

/** 表單值完整且合法時才組出 API 輸入，否則回傳 null。 */
function toQuoteInput(values: Partial<FormValues> | undefined): QuoteInput | null {
  if (!values) return null;
  const { customer_tier, product_type, quantity, is_rush, delivery_region } = values;
  if (!customer_tier || !product_type || !delivery_region || !isPositiveInteger(quantity)) return null;
  return { customer_tier, product_type, quantity, is_rush: Boolean(is_rush), delivery_region };
}

export default function QuoteFormPage() {
  const [form] = Form.useForm<FormValues>();
  const { message } = AntApp.useApp();
  const navigate = useNavigate();
  const options = useOptions();

  const values = Form.useWatch([], form) as Partial<FormValues> | undefined;
  const [preview, setPreview] = useState<QuoteCalculation | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<Quote | null>(null);

  const selectedProduct = options.product_types.find((p) => p.value === values?.product_type);
  const rushNotAllowed = selectedProduct ? !selectedProduct.rush_allowed : false;
  const rushBlocked = rushNotAllowed && Boolean(values?.is_rush);

  const quoteInput = useMemo(() => toQuoteInput(values), [values]);
  // 以字串作為 debounce 的鍵，避免物件參考變動造成重複請求
  const debouncedKey = useDebouncedValue(quoteInput && !rushBlocked ? JSON.stringify(quoteInput) : null, 300);

  // 即時試算：一律呼叫後端 /api/quotes/preview
  useEffect(() => {
    if (!debouncedKey) {
      setPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }
    const controller = new AbortController();
    setPreviewLoading(true);
    api
      .previewQuote(JSON.parse(debouncedKey) as QuoteInput, controller.signal)
      .then((result) => {
        setPreview(result);
        setPreviewError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setPreview(null);
        setPreviewError(err instanceof ApiError ? err.message : '試算失敗，請稍後再試。');
      })
      .finally(() => {
        if (!controller.signal.aborted) setPreviewLoading(false);
      });
    return () => controller.abort();
  }, [debouncedKey]);

  const handleSubmit = async (formValues: FormValues) => {
    const input = toQuoteInput(formValues);
    if (!input || rushBlocked) return;
    setSubmitting(true);
    try {
      setCreated(await api.createQuote(input));
    } catch (err) {
      // 後端仍回傳業務錯誤（例如 RUSH_NOT_ALLOWED）時顯示原因
      message.error(err instanceof ApiError ? err.message : '建立報價單失敗，請稍後再試。');
    } finally {
      setSubmitting(false);
    }
  };

  // 送出鈕停用時瀏覽器不會隱含送出表單，onFinish 前的驗證也就不會執行（BUG-003）。
  // 因此在輸入框按 Enter 且輸入不完整時，主動驗證全部欄位以標示缺漏；下拉選單的 Enter 留給選單本身使用。
  const handleFormKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || (quoteInput && !rushBlocked)) return;
    if ((e.target as HTMLElement).closest('.ant-select')) return;
    e.preventDefault();
    form.validateFields().catch(() => undefined);
  };

  const handleReset = () => {
    setCreated(null);
    setPreview(null);
    form.resetFields();
  };

  if (created) {
    return (
      <Card>
        <Result
          status="success"
          title={`報價單已建立：${created.quote_no}`}
          subTitle={`總金額 NT$ ${formatMoney(created.total_amount)} 元，預計交期 ${created.lead_time_days} 天，目前狀態：待審核`}
          extra={[
            <Button type="primary" key="list" onClick={() => navigate('/quotes')}>
              前往報價列表
            </Button>,
            <Button key="again" onClick={handleReset}>
              再建立一筆
            </Button>,
          ]}
        />
      </Card>
    );
  }

  const emptyText = rushBlocked
    ? '軟硬結合板不接受急件，請取消急件後再試算'
    : '請完成左側欄位，系統將自動試算';

  return (
    <Row gutter={[24, 24]}>
      <Col xs={24} lg={11}>
        <Card title="新增報價">
          <Form<FormValues>
            form={form}
            layout="vertical"
            initialValues={INITIAL_VALUES}
            onFinish={handleSubmit}
            onKeyDown={handleFormKeyDown}
            requiredMark
          >
            <Form.Item name="customer_tier" label="客戶等級" rules={[{ required: true, message: '請選擇客戶等級' }]}>
              <Select
                placeholder="請選擇客戶等級"
                options={options.customer_tiers.map((o) => ({ value: o.value, label: o.label }))}
              />
            </Form.Item>

            <Form.Item name="product_type" label="產品類型" rules={[{ required: true, message: '請選擇產品類型' }]}>
              <Select
                placeholder="請選擇產品類型"
                options={options.product_types.map((o) => ({ value: o.value, label: o.label }))}
              />
            </Form.Item>

            <Form.Item
              name="quantity"
              label="數量（片）"
              // InputNumber 對無法解析的輸入（如 abc）不觸發 onChange，離開欄位時也要驗證，才會提示「請輸入數量」（BUG-002）
              validateTrigger={['onChange', 'onBlur']}
              rules={[
                { required: true, message: '請輸入數量' },
                {
                  validator: (_, value: unknown) =>
                    value == null || isPositiveInteger(value)
                      ? Promise.resolve()
                      : Promise.reject(new Error('數量必須為正整數（≥ 1）')),
                },
              ]}
            >
              <InputNumber style={{ width: '100%' }} placeholder="例如 600" step={1} addonAfter="片" />
            </Form.Item>

            <Form.Item
              name="is_rush"
              label="急件（加收 20%，交期減 2 天）"
              valuePropName="checked"
              validateStatus={rushBlocked ? 'error' : undefined}
              help={
                rushNotAllowed ? (
                  <Typography.Text type={rushBlocked ? 'danger' : 'warning'}>
                    {options.rush_not_allowed_message}
                  </Typography.Text>
                ) : undefined
              }
            >
              <Switch checkedChildren="是" unCheckedChildren="否" />
            </Form.Item>

            <Form.Item
              name="delivery_region"
              label="交貨地區"
              rules={[{ required: true, message: '請選擇交貨地區' }]}
            >
              <Select options={options.delivery_regions.map((o) => ({ value: o.value, label: o.label }))} />
            </Form.Item>

            {rushBlocked && (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 16 }}
                message="無法送出"
                description={`${options.rush_not_allowed_message}請取消急件或改選其他產品類型。`}
              />
            )}

            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              loading={submitting}
              disabled={rushBlocked || !quoteInput}
            >
              送出報價單
            </Button>
          </Form>
        </Card>
      </Col>

      <Col xs={24} lg={13}>
        <Card title="即時試算">
          {previewError && <Alert type="error" showIcon message={previewError} style={{ marginBottom: 16 }} />}
          <CalculationDetail calculation={preview} loading={previewLoading} emptyText={emptyText} />
          <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0, fontSize: 12 }}>
            試算結果由後端計算；正式金額以送出後的報價單為準。
          </Typography.Paragraph>
        </Card>
      </Col>
    </Row>
  );
}
