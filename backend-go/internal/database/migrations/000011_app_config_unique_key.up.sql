-- Ensure unique index on public.t_app_config(config_key) for safe config upserts
CREATE UNIQUE INDEX IF NOT EXISTS ux_t_app_config_config_key
    ON public.t_app_config (config_key);
