package v1

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/canonical/lxd/lxd/response"
	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/auth"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/cluster_link"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/replication"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/database/store"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/logger"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/types"
)

// Replications is the endpoint group to set up the replication of a project between two managed clusters.
var Replications = types.RouteGroup{
	Prefix: "replications",
	Middlewares: []types.RouteMiddleware{
		auth.AuthMiddleware,
	},
	Endpoints: []types.Endpoint{
		{
			Method:  http.MethodPost,
			Handler: replicationsPost,
		},
	},
}

// replicationsPost sets up the replication of a project from a source cluster to a replica cluster.
func replicationsPost(rc types.RouteConfig) types.EndpointHandler {
	return func(w http.ResponseWriter, r *http.Request) error {
		var req models.ReplicationsPost
		err := json.NewDecoder(r.Body).Decode(&req)
		if err != nil {
			return response.BadRequest(err).Render(w, r)
		}

		err = replication.Validate(req)
		if err != nil {
			return response.SmartError(err).Render(w, r)
		}

		clusters, err := loadRemoteClusters(rc, r)
		if err != nil {
			return response.SmartError(err).Render(w, r)
		}

		source := cluster_link.FindCluster(clusters, req.SourceCluster)
		if source == nil {
			return response.NotFound(fmt.Errorf("Remote cluster %q not found", req.SourceCluster)).Render(w, r)
		}

		replica := cluster_link.FindCluster(clusters, req.ReplicaCluster)
		if replica == nil {
			return response.NotFound(fmt.Errorf("Remote cluster %q not found", req.ReplicaCluster)).Render(w, r)
		}

		// Waiting for the replica mode operations takes longer than the default server write timeout allows.
		err = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(replication.Timeout))
		if err != nil {
			return response.InternalError(fmt.Errorf("Failed to extend the response deadline: %w", err)).Render(w, r)
		}

		ctx, cancel := context.WithTimeout(r.Context(), replication.Timeout-replication.RollbackTimeout)
		defer cancel()

		result, err := replication.SetUp(ctx, replicationClient{rc: rc, r: r}, *source, *replica, req)
		if err != nil {
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				err = api.StatusErrorf(http.StatusGatewayTimeout, "Replication setup timed out: %v", err)
			}

			logger.Log.Errorw("Replication setup failed", "source_cluster", req.SourceCluster, "project", req.Project, "replica_cluster", req.ReplicaCluster, "error", err)
			return response.SmartError(err).Render(w, r)
		}

		return response.SyncResponse(true, result).Render(w, r)
	}
}

// replicationClient sends the requests of a replication setup to the cluster connectors, with the credentials of the
// user of the request.
type replicationClient struct {
	rc types.RouteConfig
	r  *http.Request
}

// Request implements replication.Client.
func (c replicationClient) Request(ctx context.Context, cluster store.RemoteClusterWithDetail, method string, path string, payload any, target any) error {
	return requestClusterMemberWithBody(c.rc, c.r.WithContext(ctx), method, cluster, path, payload, target, cluster_link.MaxResponseBytes)
}
