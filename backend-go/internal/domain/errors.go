package domain

import "errors"

var (
	ErrNotFound            = errors.New("resource not found")
	ErrInvalidInput        = errors.New("invalid input")
	ErrInvalidCredentials  = errors.New("invalid username or password")
	ErrUserInactive        = errors.New("user account is inactive")
	ErrUserExpired         = errors.New("masa berlaku akun telah berakhir")
	ErrForbidden           = errors.New("insufficient permissions")
	ErrInvalidPIN          = errors.New("invalid supervisor PIN")
	ErrSessionAlreadyOpen  = errors.New("an open cashier session already exists for this user and branch")
	ErrSessionNotOpen      = errors.New("cashier session is already closed or not open")
	ErrEmptyCart           = errors.New("cart cannot be empty")
	ErrInsufficientPayment = errors.New("payment amount is less than grand total")
	ErrAlreadyVoided       = errors.New("transaction is already voided")
)
