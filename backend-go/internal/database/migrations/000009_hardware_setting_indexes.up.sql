-- Ensure t_terminal_setting (frmSettingHardware) has unique terminal_name index for safe upsert
CREATE UNIQUE INDEX IF NOT EXISTS ux_t_terminal_setting_terminal_name
    ON public.t_terminal_setting (LOWER(terminal_name));
