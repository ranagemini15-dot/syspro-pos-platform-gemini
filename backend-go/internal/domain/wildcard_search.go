package domain

// WildcardSearchResult groups live Spotlight wildcard search hits across SYSPro POS entities.
type WildcardSearchResult struct {
	Query        string               `json:"query"`
	Normalized   string               `json:"normalized"`
	TotalCount   int                  `json:"total_count"`
	ElapsedMs    int64                `json:"elapsed_ms"`
	Products     []WildcardSearchHit  `json:"products"`
	Transactions []WildcardSearchHit  `json:"transactions"`
	Customers    []WildcardSearchHit  `json:"customers"`
	Suppliers    []WildcardSearchHit  `json:"suppliers"`
	Events       []WildcardSearchHit  `json:"events"`
}

// WildcardSearchHit is a uniform item returned by global Spotlight wildcard search.
type WildcardSearchHit struct {
	Type         string   `json:"type"` // product | transaction | customer | supplier | event
	Code         string   `json:"code"`
	Title        string   `json:"title"`
	Subtitle     string   `json:"subtitle"`
	Badge        string   `json:"badge,omitempty"`
	Meta         string   `json:"meta,omitempty"`
	Amount       float64  `json:"amount,omitempty"`
	QtyAvailable *float64 `json:"qty_available,omitempty"`
	Route        string   `json:"route"`
}
