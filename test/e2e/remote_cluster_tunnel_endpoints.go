package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/test/helpers"
)

// tunnelEndpointCase is a request against one of the tunnel enabled remote cluster endpoints.
type tunnelEndpointCase struct {
	condition    string
	method       string
	url          *api.URL
	input        any
	expectStatus int
	expectInBody string
}

// checkTunnelEndpointCase sends the request of the given case and logs whether the response matches it.
func checkTunnelEndpointCase(t *testing.T, c tunnelEndpointCase, query func(method string, url *api.URL, input any) (int, error)) {
	statusCode, err := query(c.method, c.url, c.input)

	var outcomeErr error
	if statusCode != c.expectStatus {
		outcomeErr = fmt.Errorf("expected status %d, got %d (err: %v)", c.expectStatus, statusCode, err)
	} else if c.expectInBody != "" && (err == nil || !strings.Contains(err.Error(), c.expectInBody)) {
		outcomeErr = fmt.Errorf("expected error containing %q, got %v", c.expectInBody, err)
	} else if c.expectStatus >= http.StatusBadRequest && err == nil {
		outcomeErr = fmt.Errorf("expected an error response for status %d", statusCode)
	}

	helpers.LogTestOutcome(t, c.condition, outcomeErr)
}

// testRemoteClusterTunnelEndpointsPrecheck verifies that the cluster connector validates replicator, project and
// operation requests before sending anything over the tunnel. The fake clusters used in e2e tests never open a
// tunnel, so a valid request must fail with a "Tunnel not found" error.
func testRemoteClusterTunnelEndpointsPrecheck(env *helpers.Environment) (testName string, testFunc func(t *testing.T)) {
	return "tunnel endpoints validate requests before using the tunnel", func(t *testing.T) {
		clusterName := helpers.GetRandomName("tunnel_endpoints_e2e")

		defer func() {
			env.RemoveRemoteCluster(clusterName)
			env.RemoveRemoteClusterToken(clusterName)
		}()

		condition := "Should register a remote cluster"
		_, err := helpers.RegisterRemoteCluster(env, clusterName)
		helpers.LogTestOutcome(t, condition, err)
		if err != nil {
			return
		}

		// The internal cluster connector endpoints expect the headers the management API
		// sets when forwarding a user request.
		internalHeaders := func(req *http.Request) error {
			req.Header.Set("Authorization", "******")
			req.Header.Set("X-User-Secret", "e2e-test-secret")
			return nil
		}

		query := func(method string, url *api.URL, input any) (int, error) {
			return helpers.QueryClusterConnectorInternal(env, method, url, input, nil, internalHeaders)
		}

		path := func(cluster string, rawQuery string, segments ...string) *api.URL {
			u := api.NewURL().Scheme("https").Host(env.ClusterConnectorHostPort()).Path(append([]string{"1.0", "remote-cluster", cluster}, segments...)...)
			u.RawQuery = rawQuery
			return u
		}

		projectQuery := "project=default"
		missingCluster := helpers.GetRandomName("missing")

		cases := []tunnelEndpointCase{
			// Replicators
			{"Should reject a replicator creation without a project", http.MethodPost, path(clusterName, "", "replicators"), map[string]any{"name": "rep"}, http.StatusBadRequest, "Missing project"},
			{"Should reject a replicator creation without a name", http.MethodPost, path(clusterName, projectQuery, "replicators"), map[string]any{}, http.StatusBadRequest, "Missing replicator name"},
			{"Should reject a replicator creation with an invalid body", http.MethodPost, path(clusterName, projectQuery, "replicators"), "not an object", http.StatusBadRequest, "Failed to parse request body"},
			{"Should reject a replicator lookup without a project", http.MethodGet, path(clusterName, "", "replicators", "rep"), nil, http.StatusBadRequest, "Missing project"},
			{"Should reject a replicator update without a project", http.MethodPut, path(clusterName, "", "replicators", "rep"), map[string]any{}, http.StatusBadRequest, "Missing project"},
			{"Should reject a replicator update with an invalid body", http.MethodPut, path(clusterName, projectQuery, "replicators", "rep"), "not an object", http.StatusBadRequest, "Failed to parse request body"},
			{"Should reject a replicator deletion without a project", http.MethodDelete, path(clusterName, "", "replicators", "rep"), nil, http.StatusBadRequest, "Missing project"},
			{"Should reject a replicator state lookup without a project", http.MethodGet, path(clusterName, "", "replicators", "rep", "state"), nil, http.StatusBadRequest, "Missing project"},
			{"Should reject a replicator run without a project", http.MethodPut, path(clusterName, "", "replicators", "rep", "state"), map[string]any{"action": "start"}, http.StatusBadRequest, "Missing project"},
			{"Should reject an unsupported replicator action", http.MethodPut, path(clusterName, projectQuery, "replicators", "rep", "state"), map[string]any{"action": "bogus"}, http.StatusBadRequest, "Unsupported replicator action"},
			{"Should reject a missing replicator action", http.MethodPut, path(clusterName, projectQuery, "replicators", "rep", "state"), map[string]any{}, http.StatusBadRequest, "Unsupported replicator action"},
			{"Should report an unknown cluster when listing replicators", http.MethodGet, path(missingCluster, "", "replicators"), nil, http.StatusNotFound, ""},
			{"Should fail to list replicators of a cluster without a tunnel", http.MethodGet, path(clusterName, "", "replicators"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to create a replicator on a cluster without a tunnel", http.MethodPost, path(clusterName, projectQuery, "replicators"), map[string]any{"name": "rep"}, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to get a replicator of a cluster without a tunnel", http.MethodGet, path(clusterName, projectQuery, "replicators", "rep"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to update a replicator on a cluster without a tunnel", http.MethodPut, path(clusterName, projectQuery, "replicators", "rep"), map[string]any{}, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to delete a replicator on a cluster without a tunnel", http.MethodDelete, path(clusterName, projectQuery, "replicators", "rep"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to get a replicator state of a cluster without a tunnel", http.MethodGet, path(clusterName, projectQuery, "replicators", "rep", "state"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to run a replicator on a cluster without a tunnel", http.MethodPut, path(clusterName, projectQuery, "replicators", "rep", "state"), map[string]any{"action": "start"}, http.StatusBadGateway, "Tunnel not found"},

			// Projects
			{"Should reject a project creation without a name", http.MethodPost, path(clusterName, "", "projects"), map[string]any{}, http.StatusBadRequest, "Missing project name"},
			{"Should reject a project creation with an invalid body", http.MethodPost, path(clusterName, "", "projects"), "not an object", http.StatusBadRequest, "Failed to parse request body"},
			{"Should reject a project update with an invalid body", http.MethodPut, path(clusterName, "", "projects", "default"), "not an object", http.StatusBadRequest, "Failed to parse request body"},
			{"Should reject an invalid force flag on a project state update", http.MethodPut, path(clusterName, "force=typo", "projects", "default", "state"), map[string]any{}, http.StatusBadRequest, "Invalid force value"},
			{"Should reject a project state update with an invalid body", http.MethodPut, path(clusterName, "", "projects", "default", "state"), "not an object", http.StatusBadRequest, "Failed to parse request body"},
			{"Should report an unknown cluster when listing projects", http.MethodGet, path(missingCluster, "", "projects"), nil, http.StatusNotFound, ""},
			{"Should fail to list projects of a cluster without a tunnel", http.MethodGet, path(clusterName, "", "projects"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to create a project on a cluster without a tunnel", http.MethodPost, path(clusterName, "", "projects"), map[string]any{"name": "proj"}, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to get a project of a cluster without a tunnel", http.MethodGet, path(clusterName, "", "projects", "default"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to update a project on a cluster without a tunnel", http.MethodPut, path(clusterName, "", "projects", "default"), map[string]any{}, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to get a project state of a cluster without a tunnel", http.MethodGet, path(clusterName, "", "projects", "default", "state"), nil, http.StatusBadGateway, "Tunnel not found"},
			{"Should fail to update a project state of a cluster without a tunnel", http.MethodPut, path(clusterName, "force=true", "projects", "default", "state"), map[string]any{}, http.StatusBadGateway, "Tunnel not found"},

			// Operations
			{"Should report an unknown cluster when getting an operation", http.MethodGet, path(missingCluster, "", "operations", "op"), nil, http.StatusNotFound, ""},
			{"Should fail to get an operation of a cluster without a tunnel", http.MethodGet, path(clusterName, "", "operations", "op"), nil, http.StatusBadGateway, "Tunnel not found"},
		}

		for _, c := range cases {
			checkTunnelEndpointCase(t, c, query)
		}
	}
}

// testRemoteClusterTunnelEndpointsAPI verifies that the management API rejects replicator, project and operation
// requests for unknown clusters and for clusters without a tunnel, instead of forwarding them.
func testRemoteClusterTunnelEndpointsAPI(env *helpers.Environment) (testName string, testFunc func(t *testing.T)) {
	return "tunnel endpoints API rejects clusters without a tunnel", func(t *testing.T) {
		clusterName := helpers.GetRandomName("tunnel_endpoints_api_e2e")

		defer func() {
			env.RemoveRemoteCluster(clusterName)
			env.RemoveRemoteClusterToken(clusterName)
		}()

		condition := "Should register a remote cluster"
		_, err := helpers.RegisterRemoteCluster(env, clusterName)
		helpers.LogTestOutcome(t, condition, err)
		if err != nil {
			return
		}

		certPublicKey, err := env.ManagementAPICert().PublicKeyX509()
		if err != nil {
			helpers.LogTestOutcome(t, "Should load the management API certificate", err)
			return
		}

		adminHeaders, err := env.ManagementAPILoginHeaders(certPublicKey)
		if err != nil {
			helpers.LogTestOutcome(t, "Should log in as admin", err)
			return
		}

		query := func(method string, url *api.URL, input any) (int, error) {
			return helpers.QueryManagementAPI(env, method, url, input, nil, adminHeaders)
		}

		path := func(cluster string, rawQuery string, segments ...string) *api.URL {
			u := api.NewURL().Scheme("https").Host(env.ManagementAPIHostPort()).Path(append([]string{"1.0", "remote-cluster", cluster}, segments...)...)
			u.RawQuery = rawQuery
			return u
		}

		missingCluster := helpers.GetRandomName("missing")

		endpoints := []struct {
			name     string
			method   string
			rawQuery string
			segments []string
			input    any
		}{
			{"list replicators", http.MethodGet, "", []string{"replicators"}, nil},
			{"create a replicator", http.MethodPost, "project=default", []string{"replicators"}, map[string]any{"name": "rep"}},
			{"get a replicator", http.MethodGet, "project=default", []string{"replicators", "rep"}, nil},
			{"update a replicator", http.MethodPut, "project=default", []string{"replicators", "rep"}, map[string]any{}},
			{"delete a replicator", http.MethodDelete, "project=default", []string{"replicators", "rep"}, nil},
			{"get a replicator state", http.MethodGet, "project=default", []string{"replicators", "rep", "state"}, nil},
			{"run a replicator", http.MethodPut, "project=default", []string{"replicators", "rep", "state"}, map[string]any{"action": "start"}},
			{"list projects", http.MethodGet, "", []string{"projects"}, nil},
			{"create a project", http.MethodPost, "", []string{"projects"}, map[string]any{"name": "proj"}},
			{"get a project", http.MethodGet, "", []string{"projects", "default"}, nil},
			{"update a project", http.MethodPut, "", []string{"projects", "default"}, map[string]any{}},
			{"get a project state", http.MethodGet, "", []string{"projects", "default", "state"}, nil},
			{"update a project state", http.MethodPut, "force=true", []string{"projects", "default", "state"}, map[string]any{}},
			{"get an operation", http.MethodGet, "", []string{"operations", "op"}, nil},
		}

		var cases []tunnelEndpointCase
		for _, e := range endpoints {
			cases = append(cases,
				tunnelEndpointCase{
					condition:    "Should report an unknown cluster when trying to " + e.name,
					method:       e.method,
					url:          path(missingCluster, e.rawQuery, e.segments...),
					input:        e.input,
					expectStatus: http.StatusNotFound,
				},
				tunnelEndpointCase{
					condition:    "Should reject a cluster without a tunnel when trying to " + e.name,
					method:       e.method,
					url:          path(clusterName, e.rawQuery, e.segments...),
					input:        e.input,
					expectStatus: http.StatusBadRequest,
					expectInBody: "does not have an active tunnel",
				},
			)
		}

		for _, c := range cases {
			checkTunnelEndpointCase(t, c, query)
		}
	}
}
