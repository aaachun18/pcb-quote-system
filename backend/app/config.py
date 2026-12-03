"""環境變數設定。"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # 本機未設定時使用 SQLite 方便開發；Docker 內由 docker-compose 注入 MySQL 連線字串
    database_url: str = "sqlite:///./dev.db"
    # 逗號分隔
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    # 啟動時若資料表為空，是否塞入範例報價單
    seed_sample_data: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
