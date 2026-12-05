package gateway

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"strings"
)

const encPrefix = "enc:v1:"

func deriveAESKey(masterSecret string) []byte {
	sum := sha256.Sum256([]byte("syspro-pg-key:" + strings.TrimSpace(masterSecret)))
	return sum[:]
}

func EncryptSecret(plain, masterSecret string) (string, error) {
	trimmed := strings.TrimSpace(plain)
	if trimmed == "" {
		return "", nil
	}
	if strings.HasPrefix(trimmed, encPrefix) {
		return trimmed, nil
	}
	block, err := aes.NewCipher(deriveAESKey(masterSecret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, []byte(trimmed), nil)
	return encPrefix + base64.StdEncoding.EncodeToString(sealed), nil
}

func DecryptSecret(stored, masterSecret string) (string, error) {
	trimmed := strings.TrimSpace(stored)
	if trimmed == "" {
		return "", nil
	}
	if !strings.HasPrefix(trimmed, encPrefix) {
		return trimmed, nil
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(trimmed, encPrefix))
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(deriveAESKey(masterSecret))
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	ns := gcm.NonceSize()
	if len(raw) < ns {
		return "", errors.New("ciphertext too short")
	}
	plain, err := gcm.Open(nil, raw[:ns], raw[ns:], nil)
	if err != nil {
		return "", err
	}
	return string(plain), nil
}
