package middleware

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/canonical/lxd/lxd/response"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/logger"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/request"
	"github.com/google/uuid"
)

// RequestTrace is a middleware that adds a trace ID and timestamp to the request context.
func RequestTrace(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, err := uuid.NewUUID()
		if err != nil {
			err := response.InternalError(err).Render(w, r)
			if err != nil {
				logger.Log.Errorf("Failed rendering internal error response due to failed UUID generation: %v", err)
			}
			return
		}

		v := request.Values{
			TraceID: id.String(),
			Now:     time.Now(),
		}
		ctx := context.WithValue(r.Context(), request.RequestKey(), &v)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// LogRequest is a middleware that logs a request/response cycle.
func LogRequest(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Skip logging wrapper for WebSocket upgrade requests to preserve Hijacker
		if strings.ToLower(r.Header.Get("Upgrade")) == "websocket" {
			next.ServeHTTP(w, r)
			return
		}

		ctx := r.Context()
		// If the context is missing this value, we can't log anything
		v, err := request.GetValues(ctx)
		if err != nil {
			err := response.InternalError(err).Render(w, r)
			if err != nil {
				logger.Log.Errorf("Failed rendering internal error response due to missing request values: %v", err)
			}
			return
		}

		// Generate a new trace ID
		logger.Log.Infow(
			"request started",
			"traceid", v.TraceID,
			"method", r.Method,
			"path", r.URL.Path,
			"remoteaddr", r.RemoteAddr,
		)

		// Create a custom response writer to capture status code
		rw := &responseWriter{ResponseWriter: w, statusCode: http.StatusOK, req: r}
		next.ServeHTTP(rw, r)

		logger.Log.Infow(
			"request completed",
			"traceid", v.TraceID,
			"method", r.Method,
			"path", r.URL.Path,
			"remoteaddr", r.RemoteAddr,
			"statuscode", rw.statusCode,
			"since", time.Since(v.Now),
		)
	})
}

// Custom response writer to capture status code and request context.
type responseWriter struct {
	http.ResponseWriter
	statusCode int
	req        *http.Request
}

// WriteHeader captures the status code.
func (rw *responseWriter) WriteHeader(code int) {
	rw.statusCode = code
	rw.ResponseWriter.WriteHeader(code)
}

// Unwrap returns the wrapped response writer, so that http.ResponseController can reach it, e.g. to extend the write
// deadline of a long-running request.
func (rw *responseWriter) Unwrap() http.ResponseWriter {
	return rw.ResponseWriter
}
