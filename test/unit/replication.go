package main

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/canonical/lxd/shared/api"
	"github.com/canonical/microcloud-cluster-manager/internal/app/management-api/core/replication"
	"github.com/canonical/microcloud-cluster-manager/internal/pkg/api/models/v1"
	"github.com/canonical/microcloud-cluster-manager/test/helpers"
)

func validReplicationsPost() models.ReplicationsPost {
	return models.ReplicationsPost{
		SourceCluster:  "source",
		Project:        "default",
		ClusterLink:    "to-replica",
		ReplicaCluster: "replica",
		Replicator:     models.ReplicationReplicator{Name: "rep"},
	}
}

func testReplication_Validate() (testName string, testFunc func(t *testing.T)) {
	return "Replication Validate rejects incomplete or inconsistent requests", func(t *testing.T) {
		condition := "Replication requests should name all resources, two different clusters and a consistent replicator link"

		cases := []struct {
			name   string
			modify func(req *models.ReplicationsPost)
			valid  bool
		}{
			{"valid", func(req *models.ReplicationsPost) {}, true},
			{"matching replicator link", func(req *models.ReplicationsPost) {
				req.Replicator.Config = map[string]string{"cluster": "to-replica", "schedule": "@daily"}
			}, true},
			{"missing source", func(req *models.ReplicationsPost) { req.SourceCluster = "" }, false},
			{"missing project", func(req *models.ReplicationsPost) { req.Project = " " }, false},
			{"missing link", func(req *models.ReplicationsPost) { req.ClusterLink = "" }, false},
			{"missing replica", func(req *models.ReplicationsPost) { req.ReplicaCluster = "" }, false},
			{"missing replicator name", func(req *models.ReplicationsPost) { req.Replicator.Name = "" }, false},
			{"same clusters", func(req *models.ReplicationsPost) { req.ReplicaCluster = req.SourceCluster }, false},
			{"other replicator link", func(req *models.ReplicationsPost) {
				req.Replicator.Config = map[string]string{"cluster": "other"}
			}, false},
		}

		var err error
		for _, c := range cases {
			req := validReplicationsPost()
			c.modify(&req)
			validateErr := replication.Validate(req)
			if c.valid && validateErr != nil {
				err = errors.Join(err, fmt.Errorf("%s: unexpected error %v", c.name, validateErr))
			}

			if !c.valid && !api.StatusErrorCheck(validateErr, http.StatusBadRequest) {
				err = errors.Join(err, fmt.Errorf("%s: expected bad request, got %v", c.name, validateErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_CheckSourceProject() (testName string, testFunc func(t *testing.T)) {
	return "Replication CheckSourceProject rejects projects already taking part in a replication", func(t *testing.T) {
		condition := "Source projects with a replica mode or another cluster link should be rejected with a conflict"

		project := func(mode string, link string) api.Project {
			p := api.Project{Name: "default", ReplicaMode: mode, Config: map[string]string{}}
			if link != "" {
				p.Config["replica.cluster"] = link
			}

			return p
		}

		cases := []struct {
			name    string
			project api.Project
			valid   bool
		}{
			{"no replication", project("", ""), true},
			{"same link configured", project("", "to-replica"), true},
			{"other link configured", project("", "other"), false},
			{"leader", project(api.ReplicatorProjectModeLeader, "to-replica"), false},
			{"standby", project(api.ReplicatorProjectModeStandby, ""), false},
		}

		var err error
		for _, c := range cases {
			checkErr := replication.CheckSourceProject(c.project, "source", "to-replica")
			if c.valid && checkErr != nil {
				err = errors.Join(err, fmt.Errorf("%s: unexpected error %v", c.name, checkErr))
			}

			if !c.valid && !api.StatusErrorCheck(checkErr, http.StatusConflict) {
				err = errors.Join(err, fmt.Errorf("%s: expected conflict, got %v", c.name, checkErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_CheckSourceLink() (testName string, testFunc func(t *testing.T)) {
	return "Replication CheckSourceLink requires a bidirectional link to the replica cluster", func(t *testing.T) {
		condition := "Source links must be bidirectional and point at the replica cluster UUID"

		link := func(linkType string, uuid string) api.ClusterLink {
			return api.ClusterLink{Name: "to-replica", Type: linkType, Config: map[string]string{"volatile.uuid": uuid}}
		}

		cases := []struct {
			name        string
			link        api.ClusterLink
			replicaUUID string
			status      int
		}{
			{"matching", link(api.ClusterLinkTypeBidirectional, "uuid-replica"), "uuid-replica", 0},
			{"unidirectional", link(api.ClusterLinkTypeUnidirectional, "uuid-replica"), "uuid-replica", http.StatusBadRequest},
			{"other target", link(api.ClusterLinkTypeBidirectional, "uuid-other"), "uuid-replica", http.StatusBadRequest},
			{"missing link uuid", link(api.ClusterLinkTypeBidirectional, ""), "uuid-replica", http.StatusConflict},
			{"missing replica uuid", link(api.ClusterLinkTypeBidirectional, "uuid-replica"), "", http.StatusConflict},
		}

		var err error
		for _, c := range cases {
			checkErr := replication.CheckSourceLink(c.link, "source", "replica", c.replicaUUID)
			if c.status == 0 && checkErr != nil {
				err = errors.Join(err, fmt.Errorf("%s: unexpected error %v", c.name, checkErr))
			}

			if c.status != 0 && !api.StatusErrorCheck(checkErr, c.status) {
				err = errors.Join(err, fmt.Errorf("%s: expected status %d, got %v", c.name, c.status, checkErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_Requests() (testName string, testFunc func(t *testing.T)) {
	return "Replication requests set the cluster links without changing their input", func(t *testing.T) {
		condition := "Project and replicator requests should carry the cluster link and leave the source data untouched"

		var err error

		source := api.Project{Name: "default", Description: "desc", Config: map[string]string{"features.images": "true"}}
		put := replication.ProjectPutWithClusterLink(source, "to-replica")
		if put.Description != "desc" || put.Config["features.images"] != "true" || put.Config["replica.cluster"] != "to-replica" {
			err = errors.Join(err, fmt.Errorf("unexpected source project put %+v", put))
		}

		if _, changed := source.Config["replica.cluster"]; changed {
			err = errors.Join(err, errors.New("source project config was modified"))
		}

		empty := replication.ProjectPutWithClusterLink(api.Project{}, "to-source")
		if len(empty.Config) != 1 || empty.Config["replica.cluster"] != "to-source" {
			err = errors.Join(err, fmt.Errorf("unexpected new project put %+v", empty))
		}

		replicatorConfig := map[string]string{"schedule": "@daily"}
		replicator := replication.ReplicatorPost(models.ReplicationReplicator{Name: "rep", Description: "d", Config: replicatorConfig}, "to-replica")
		if replicator.Name != "rep" || replicator.Description != "d" || replicator.Config["cluster"] != "to-replica" || replicator.Config["schedule"] != "@daily" {
			err = errors.Join(err, fmt.Errorf("unexpected replicator post %+v", replicator))
		}

		if _, changed := replicatorConfig["cluster"]; changed {
			err = errors.Join(err, errors.New("replicator input config was modified"))
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_OperationResult() (testName string, testFunc func(t *testing.T)) {
	return "Replication OperationResult reports finished operations", func(t *testing.T) {
		condition := "Running operations are not done, succeeded ones have no error, failed and cancelled ones do"

		cases := []struct {
			name    string
			op      api.Operation
			done    bool
			wantErr bool
		}{
			{"running", api.Operation{ID: "1", StatusCode: api.Running, Status: "Running"}, false, false},
			{"pending", api.Operation{ID: "1", StatusCode: api.Pending, Status: "Pending"}, false, false},
			{"success", api.Operation{ID: "1", StatusCode: api.Success, Status: "Success"}, true, false},
			{"failure", api.Operation{ID: "1", StatusCode: api.Failure, Status: "Failure", Err: "boom"}, true, true},
			{"cancelled", api.Operation{ID: "1", StatusCode: api.Cancelled, Status: "Cancelled"}, true, true},
		}

		var err error
		for _, c := range cases {
			done, opErr := replication.OperationResult(c.op)
			if done != c.done || (opErr != nil) != c.wantErr {
				err = errors.Join(err, fmt.Errorf("%s: got done=%v err=%v", c.name, done, opErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_Paths() (testName string, testFunc func(t *testing.T)) {
	return "Replication paths escape user input", func(t *testing.T) {
		condition := "Cluster connector paths used by the replication setup should escape user input"

		cases := []struct{ got, want string }{
			{replication.ProjectPath("default"), "/projects/default"},
			{replication.ProjectPath("../x?y=1"), "/projects/..%2Fx%3Fy=1"},
			{replication.ProjectStatePath("default"), "/projects/default/state"},
			{replication.ReplicatorsPath("my project"), "/replicators?project=my+project"},
			{replication.ReplicatorPath("default", "a/b"), "/replicators/a%2Fb?project=default"},
			{replication.OperationPath("op/1"), "/operations/op%2F1"},
		}

		var err error
		for _, c := range cases {
			if c.got != c.want {
				err = errors.Join(err, fmt.Errorf("expected path %q, got %q", c.want, c.got))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_CheckAPIExtensions() (testName string, testFunc func(t *testing.T)) {
	return "Replication CheckAPIExtensions requires all replication extensions", func(t *testing.T) {
		condition := "Clusters missing any required API extension should be rejected"

		var err error
		all := api.Server{APIExtensions: []string{"cluster_links", "replicators", "project_replica_mode", "other"}}
		checkErr := replication.CheckAPIExtensions(all, "c")
		if checkErr != nil {
			err = errors.Join(err, fmt.Errorf("unexpected error %v", checkErr))
		}

		for _, missing := range replication.RequiredAPIExtensions {
			server := api.Server{}
			for _, extension := range replication.RequiredAPIExtensions {
				if extension != missing {
					server.APIExtensions = append(server.APIExtensions, extension)
				}
			}

			checkErr = replication.CheckAPIExtensions(server, "c")
			if !api.StatusErrorCheck(checkErr, http.StatusBadRequest) {
				err = errors.Join(err, fmt.Errorf("missing %q: expected bad request, got %v", missing, checkErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_CheckReplicaProject() (testName string, testFunc func(t *testing.T)) {
	return "Replication CheckReplicaProject only reuses empty projects outside a replication", func(t *testing.T) {
		condition := "Existing replica projects with instances, a replica mode or another cluster link should be rejected"

		cases := []struct {
			name    string
			project api.Project
			valid   bool
		}{
			{"empty", api.Project{Name: "p", UsedBy: []string{"/1.0/profiles/default?project=p"}}, true},
			{"with volume", api.Project{Name: "p", UsedBy: []string{"/1.0/storage-pools/x/volumes/custom/v?project=p"}}, true},
			{"with instance", api.Project{Name: "p", UsedBy: []string{"/1.0/instances/c1?project=p"}}, false},
			{"standby", api.Project{Name: "p", ReplicaMode: api.ReplicatorProjectModeStandby}, false},
			{"same link", api.Project{Name: "p", Config: map[string]string{"replica.cluster": "to-source"}}, true},
			{"other link", api.Project{Name: "p", Config: map[string]string{"replica.cluster": "other"}}, false},
		}

		var err error
		for _, c := range cases {
			checkErr := replication.CheckReplicaProject(c.project, "c", "to-source")
			if c.valid && checkErr != nil {
				err = errors.Join(err, fmt.Errorf("%s: unexpected error %v", c.name, checkErr))
			}

			if !c.valid && !api.StatusErrorCheck(checkErr, http.StatusConflict) {
				err = errors.Join(err, fmt.Errorf("%s: expected conflict, got %v", c.name, checkErr))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}

func testReplication_CheckLinkState() (testName string, testFunc func(t *testing.T)) {
	return "Replication CheckLinkState requires a reachable and trusted member", func(t *testing.T) {
		condition := "A link needs at least one active member; untrusted and unreachable links are rejected"

		state := func(statuses ...string) api.ClusterLinkState {
			var s api.ClusterLinkState
			for _, status := range statuses {
				s.ClusterLinkMembersState = append(s.ClusterLinkMembersState, api.ClusterLinkMemberState{Status: status})
			}

			return s
		}

		cases := []struct {
			name          string
			state         api.ClusterLinkState
			valid         bool
			wantUntrusted bool
		}{
			{"active", state(api.ClusterLinkMemberStatusUnreachable, api.ClusterLinkMemberStatusActive), true, false},
			{"unauthenticated", state(api.ClusterLinkMemberStatusUnauthenticated, api.ClusterLinkMemberStatusUnreachable), false, true},
			{"unreachable", state(api.ClusterLinkMemberStatusUnreachable), false, false},
			{"no members", state(), false, false},
		}

		var err error
		for _, c := range cases {
			checkErr := replication.CheckLinkState(c.state, "l", "s", "r")
			if c.valid {
				if checkErr != nil {
					err = errors.Join(err, fmt.Errorf("%s: unexpected error %v", c.name, checkErr))
				}

				continue
			}

			if !api.StatusErrorCheck(checkErr, http.StatusConflict) {
				err = errors.Join(err, fmt.Errorf("%s: expected conflict, got %v", c.name, checkErr))
				continue
			}

			if strings.Contains(checkErr.Error(), "does not trust") != c.wantUntrusted {
				err = errors.Join(err, fmt.Errorf("%s: unexpected message %q", c.name, checkErr.Error()))
			}
		}

		helpers.LogTestOutcome(t, condition, err)
	}
}
