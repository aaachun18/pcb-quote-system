import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Options } from '../api/client';
import { FALLBACK_OPTIONS } from '../types/options';

const OptionsContext = createContext<Options>(FALLBACK_OPTIONS);

/** 啟動時向後端取得選項；後端為準，失敗時沿用與 PDF 一致的預設標籤。 */
export function OptionsProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<Options>(FALLBACK_OPTIONS);

  useEffect(() => {
    let cancelled = false;
    api
      .getOptions()
      .then((data) => {
        if (!cancelled) setOptions(data);
      })
      .catch(() => {
        // 保留預設標籤；各頁面呼叫 API 時會再顯示連線錯誤
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <OptionsContext.Provider value={options}>{children}</OptionsContext.Provider>;
}

export function useOptions(): Options {
  return useContext(OptionsContext);
}
