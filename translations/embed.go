// Package translations ships the Studio catalogs to the server installer.
package translations

import "embed"

// Catalogs contains the CSV files used by Studio and the server.
//
//go:embed studio-*.csv
var Catalogs embed.FS
