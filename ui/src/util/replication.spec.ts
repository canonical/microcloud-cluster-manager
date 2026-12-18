import type { ClusterLink, ResolvedClusterLink } from "types/cluster";
import { buildReplicationPost, getReplicationLinks } from "./replication";

const makeResolvedLink = (
  name: string,
  type: ClusterLink["type"],
  target_cluster: string | null,
): ResolvedClusterLink => ({
  link: { name, description: "", type },
  source_cluster: "source",
  target_cluster,
});

describe("getReplicationLinks", () => {
  it("keeps only bidirectional links to a managed cluster", () => {
    const links = [
      makeResolvedLink("bi", "bidirectional", "replica"),
      makeResolvedLink("bi-unmanaged", "bidirectional", null),
      makeResolvedLink("uni", "unidirectional", "replica"),
      makeResolvedLink("pub", "public", "replica"),
    ];

    expect(getReplicationLinks(links).map(({ link }) => link.name)).toEqual([
      "bi",
    ]);
  });
});

describe("buildReplicationPost", () => {
  const values = {
    project: "default",
    clusterLink: "bi",
    replicatorName: " rep ",
    replicatorDescription: "desc",
    schedule: " @daily ",
  };

  it("builds the request with trimmed name and schedule", () => {
    expect(buildReplicationPost("source", "replica", values)).toEqual({
      source_cluster: "source",
      project: "default",
      cluster_link: "bi",
      replica_cluster: "replica",
      replicator: {
        name: "rep",
        description: "desc",
        config: { schedule: "@daily" },
      },
    });
  });

  it("omits an empty schedule", () => {
    const post = buildReplicationPost("source", "replica", {
      ...values,
      schedule: " ",
    });
    expect(post.replicator.config).toEqual({});
  });
});
