package main

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
	"github.com/canonical/microcloud-cluster-manager/test/helpers"
)

// tunnelClusterName is a real MicroCloud that is enrolled with the reverse tunnel enabled:
// scripts/mcm-cluster-onboard.sh --count 2 --instance-prefix mcm-e2e.
const tunnelClusterName = "mcm-e2e-01"

// testRemoteClusterTunnel verifies that requests for a real cluster are answered by the
// cluster itself through its tunnel. There is no fallback to a direct connection, so a
// successful cluster link listing proves that the tunnel works.
func testRemoteClusterTunnel(env *helpers.Environment) (testName string, testFunc func(t *testing.T)) {
	return "lxd remote cluster requests are served through the tunnel", func(t *testing.T) {
		var condition string

		{
			condition = "Should register the tunnel"
			deadline := time.Now().Add(3 * time.Minute)
			for {
				cluster, err := helpers.FindRemoteCluster(env, tunnelClusterName)
				if err == nil && cluster.TunnelRegistered {
					break
				}

				if time.Now().After(deadline) {
					if err == nil {
						err = fmt.Errorf("tunnel not registered after 3 minutes")
					}

					helpers.LogTestOutcome(t, condition, err)
				}

				time.Sleep(5 * time.Second)
			}

			helpers.LogTestOutcome(t, condition, nil)
		}

		certPublicKey, err := env.ManagementAPICert().PublicKeyX509()
		if err != nil {
			helpers.LogTestOutcome(t, "Should load the management API certificate", err)
		}

		headers, err := env.ManagementAPILoginHeaders(certPublicKey)
		if err != nil {
			helpers.LogTestOutcome(t, "Should log in as admin", err)
		}

		remoteClusterPath := func(rawQuery string, segments ...string) *api.URL {
			u := api.NewURL().Scheme("https").Host(env.ManagementAPIHostPort()).Path(append([]string{"1.0", "remote-cluster", tunnelClusterName}, segments...)...)
			u.RawQuery = rawQuery
			return u
		}

		{
			condition = "Should list the cluster links through the tunnel"
			var clusterLinks models.ClusterLinkList
			path := api.NewURL().Scheme("https").Host(env.ManagementAPIHostPort()).Path("1.0", "cluster-links")
			path.RawQuery = url.Values{"cluster": {tunnelClusterName}}.Encode()
			statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, path, nil, &clusterLinks, headers)
			if err == nil && statusCode != http.StatusOK {
				err = fmt.Errorf("expected status %d, got %d", http.StatusOK, statusCode)
			}
			if err == nil && (clusterLinks.ClusterLinks == nil || clusterLinks.Errors == nil || len(clusterLinks.Errors) > 0) {
				err = fmt.Errorf("expected a complete cluster link list, got %+v", clusterLinks)
			}

			helpers.LogTestOutcome(t, condition, err)
		}

		{
			condition = "Should list the projects through the tunnel"
			var projects []api.Project
			statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, remoteClusterPath("", "projects"), nil, &projects, headers)
			if err == nil && statusCode != http.StatusOK {
				err = fmt.Errorf("expected status %d, got %d", http.StatusOK, statusCode)
			}
			if err == nil && !slices.ContainsFunc(projects, func(p api.Project) bool { return p.Name == api.ProjectDefaultName }) {
				err = fmt.Errorf("expected the %q project in %+v", api.ProjectDefaultName, projects)
			}

			helpers.LogTestOutcome(t, condition, err)
		}

		{
			condition = "Should get the default project and its state through the tunnel"
			var project api.Project
			statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, remoteClusterPath("", "projects", api.ProjectDefaultName), nil, &project, headers)
			if err == nil && statusCode != http.StatusOK {
				err = fmt.Errorf("expected status %d, got %d", http.StatusOK, statusCode)
			}
			if err == nil && project.Name != api.ProjectDefaultName {
				err = fmt.Errorf("expected project %q, got %+v", api.ProjectDefaultName, project)
			}

			if err == nil {
				var state api.ProjectState
				statusCode, err = helpers.QueryManagementAPI(env, http.MethodGet, remoteClusterPath("", "projects", api.ProjectDefaultName, "state"), nil, &state, headers)
				if err == nil && statusCode != http.StatusOK {
					err = fmt.Errorf("expected status %d, got %d", http.StatusOK, statusCode)
				}
			}

			helpers.LogTestOutcome(t, condition, err)
		}

		{
			condition = "Should list the replicators through the tunnel"
			for _, rawQuery := range []string{"", url.Values{"project": {api.ProjectDefaultName}}.Encode()} {
				var replicators []api.Replicator
				statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, remoteClusterPath(rawQuery, "replicators"), nil, &replicators, headers)
				if err == nil && statusCode != http.StatusOK {
					err = fmt.Errorf("expected status %d, got %d", http.StatusOK, statusCode)
				}
				if err != nil {
					helpers.LogTestOutcome(t, condition, fmt.Errorf("query %q: %w", rawQuery, err))
				}
			}

			helpers.LogTestOutcome(t, condition, nil)
		}

		{
			condition = "Should forward a missing replicator lookup error from the cluster"
			path := remoteClusterPath(url.Values{"project": {api.ProjectDefaultName}}.Encode(), "replicators", helpers.GetRandomName("missing"))
			statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, path, nil, nil, headers)
			if statusCode != http.StatusNotFound {
				err = fmt.Errorf("expected status %d, got %d (err: %v)", http.StatusNotFound, statusCode, err)
			} else if err == nil {
				err = fmt.Errorf("expected an error response for status %d", statusCode)
			} else {
				err = nil
			}

			helpers.LogTestOutcome(t, condition, err)
		}

		{
			condition = "Should forward a missing operation error from the cluster"
			statusCode, err := helpers.QueryManagementAPI(env, http.MethodGet, remoteClusterPath("", "operations", "00000000-0000-0000-0000-000000000000"), nil, nil, headers)
			if statusCode != http.StatusNotFound {
				err = fmt.Errorf("expected status %d, got %d (err: %v)", http.StatusNotFound, statusCode, err)
			} else if err == nil {
				err = fmt.Errorf("expected an error response for status %d", statusCode)
			} else {
				err = nil
			}

			helpers.LogTestOutcome(t, condition, err)
		}
	}
}
