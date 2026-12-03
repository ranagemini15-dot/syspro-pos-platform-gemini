package config

import "testing"

func TestResolveDatabaseName(t *testing.T) {
tests := []struct {
name     string
appEnv   string
explicit string
want     string
}{
{"dev default", "development", "", DefaultDevDBName},
{"dev short alias", "dev", "", DefaultDevDBName},
{"dev overrides accidental prod db", "development", DefaultProdDBName, DefaultDevDBName},
{"dev keeps custom local db", "development", "db_syaamil_store_20240308_20260520", "db_syaamil_store_20240308_20260520"},
{"prod default", "production", "", DefaultProdDBName},
{"prod short alias", "prod", "", DefaultProdDBName},
{"prod overrides accidental dev db", "production", DefaultDevDBName, DefaultProdDBName},
}

for _, tc := range tests {
t.Run(tc.name, func(t *testing.T) {
got := resolveDatabaseName(tc.appEnv, tc.explicit, DefaultDevDBName, DefaultProdDBName)
if got != tc.want {
t.Fatalf("resolveDatabaseName(%q, %q) = %q, want %q", tc.appEnv, tc.explicit, got, tc.want)
}
})
}
}