from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    app_name: str = "Kirana-Mart MVP API"
    database_url: str = "sqlite+aiosqlite:///./kirana_mart.db"
    jwt_secret: str = "kirana-mart-mvp-dev-secret-key-2026"
    default_lat: float = 12.9716
    default_lng: float = 77.5946
    default_radius_km: float = 10.0
    allowed_radii_km: tuple[int, ...] = (3, 5, 10, 15)
    commission_rate: float = 0.08  # 8% platform commission on seller payouts

    class Config:
        env_file = ".env"


settings = Settings()
