package main

import (
	"net/http"
	"testing"

	"github.com/canonical/microcloud-cluster-manager/test/helpers"
	"github.com/getkin/kin-openapi/routers"
)

func replicationsPostBody(sourceCluster string, replicaCluster string) map[string]any {
	return map[string]any{
		"source_cluster":  sourceCluster,
		"project":         "default",
		"cluster_link":    "link",
		"replica_cluster": replicaCluster,
		"replicator":      map[string]any{"name": "replicator", "config": map[string]any{"schedule": "@daily"}},
	}
}

func testCreateReplicationBadRequest(env *helpers.Environment, router routers.Router) (testName string, testFunc func(t *testing.T)) {
	return "testCreateReplicationBadRequest POST /1.0/replications 400", func(t *testing.T) {
		condition := "400: setting up a replication with the same source and replica cluster returns error response."
		body := replicationsPostBody("same-cluster", "same-cluster")
		err := helpers.EnforceSuccessSchema(env, router, http.MethodPost, "/1.0/replications", body, http.StatusBadRequest)
		helpers.LogTestOutcome(t, condition, err)
	}
}

func testCreateReplicationNotFound(env *helpers.Environment, router routers.Router) (testName string, testFunc func(t *testing.T)) {
	return "testCreateReplicationNotFound POST /1.0/replications 404", func(t *testing.T) {
		condition := "404: setting up a replication from a non-existent cluster returns error response."
		body := replicationsPostBody("definitely-does-not-exist-99999", "definitely-does-not-exist-99998")
		err := helpers.EnforceSuccessSchema(env, router, http.MethodPost, "/1.0/replications", body, http.StatusNotFound)
		helpers.LogTestOutcome(t, condition, err)
	}
}
