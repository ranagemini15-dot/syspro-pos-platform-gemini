package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStripUTF8BOM(t *testing.T) {
	withBOM := append([]byte{0xEF, 0xBB, 0xBF}, []byte("DO $$ BEGIN END $$;")...)
	if got := string(stripUTF8BOM(withBOM)); got != "DO $$ BEGIN END $$;" {
		t.Fatalf("stripUTF8BOM(withBOM) = %q, want %q", got, "DO $$ BEGIN END $$;")
	}

	doubleBOM := append([]byte{0xEF, 0xBB, 0xBF, 0xEF, 0xBB, 0xBF}, []byte("SELECT 1;")...)
	if got := string(stripUTF8BOM(doubleBOM)); got != "SELECT 1;" {
		t.Fatalf("stripUTF8BOM(doubleBOM) = %q, want %q", got, "SELECT 1;")
	}

	plain := []byte("BEGIN; SELECT 1; COMMIT;")
	if got := string(stripUTF8BOM(plain)); got != "BEGIN; SELECT 1; COMMIT;" {
		t.Fatalf("stripUTF8BOM(plain) = %q, want %q", got, "BEGIN; SELECT 1; COMMIT;")
	}
}

func TestLoadDotEnvWithBOM(t *testing.T) {
	tmp := filepath.Join(t.TempDir(), ".env")
	content := append([]byte{0xEF, 0xBB, 0xBF}, []byte("DB_HOST=server.syaamilgroup.id\nDB_PORT=5449\n")...)
	if err := os.WriteFile(tmp, content, 0o600); err != nil {
		t.Fatalf("write temp env: %v", err)
	}
	m := loadDotEnv(tmp)
	if m["DB_HOST"] != "server.syaamilgroup.id" || m["DB_PORT"] != "5449" {
		t.Fatalf("unexpected env map: %#v", m)
	}
}
