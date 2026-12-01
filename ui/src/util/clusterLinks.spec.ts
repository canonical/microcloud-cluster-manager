import type { Cluster, ClusterLink, ResolvedClusterLink } from "types/cluster";
import {
  canCleanUpTarget,
  findCluster,
  getClusterLinkId,
  getLinkAddresses,
  getLinkDisplayAddresses,
} from "./clusterLinks";

const makeCluster = (name: string, tunnel_registered = true): Cluster =>
  ({ name, tunnel_registered }) as Cluster;

const makeLink = (
  name: string,
  overrides: Partial<ClusterLink> = {},
): ClusterLink => ({
  name,
  description: "",
  type: "bidirectional",
  ...overrides,
});

const makeResolvedLink = (
  link: ClusterLink,
  source_cluster = "source",
  target_cluster: string | null = null,
): ResolvedClusterLink => ({ link, source_cluster, target_cluster });

describe("getLinkAddresses", () => {
  it("splits and trims addresses", () => {
    const link = makeLink("a", {
      config: { "volatile.addresses": "10.0.0.1:8443, 10.0.0.2:8443" },
    });
    expect(getLinkAddresses(link)).toStrictEqual([
      "10.0.0.1:8443",
      "10.0.0.2:8443",
    ]);
  });

  it("returns an empty list without config", () => {
    expect(getLinkAddresses(makeLink("a"))).toStrictEqual([]);
  });
});

describe("getLinkDisplayAddresses", () => {
  it.each([undefined, "", "  ,  "])(
    "falls back to the pending address when confirmed addresses are %s",
    (addresses) => {
      const link = makeLink("public-images", {
        type: "public",
        config: {
          "volatile.addresses": addresses,
          "volatile.pending_address": " images.example.com:8443 ",
        },
      });
      expect(getLinkDisplayAddresses(link)).toStrictEqual([
        "images.example.com:8443",
      ]);
    },
  );

  it("prefers confirmed addresses over a pending address", () => {
    const link = makeLink("public-images", {
      type: "public",
      config: {
        "volatile.addresses": "images.example.com:8443",
        "volatile.pending_address": "old.example.com:8443",
      },
    });
    expect(getLinkDisplayAddresses(link)).toStrictEqual([
      "images.example.com:8443",
    ]);
  });
});

describe("getClusterLinkId", () => {
  it("identifies a link by its source cluster and name", () => {
    expect(getClusterLinkId(makeResolvedLink(makeLink("to-two"), "one"))).toBe(
      "one/to-two",
    );
  });
});

describe("canCleanUpTarget", () => {
  it("requires a supported link with a target UUID and a registered tunnel", () => {
    const config = { "volatile.uuid": "target-uuid" };
    const link = makeLink("a", { config });
    expect(canCleanUpTarget(link, makeCluster("two"))).toBe(true);
    expect(canCleanUpTarget(link, makeCluster("two", false))).toBe(false);
    expect(canCleanUpTarget(link, undefined)).toBe(false);
    expect(
      canCleanUpTarget(
        makeLink("p", { type: "public", config }),
        makeCluster("two"),
      ),
    ).toBe(false);
  });

  it.each([undefined, {}, { "volatile.uuid": "" }])(
    "disables cleanup without a target UUID even when a tunnel is registered",
    (config) => {
      expect(
        canCleanUpTarget(makeLink("a", { config }), makeCluster("two")),
      ).toBe(false);
    },
  );
});

describe("findCluster", () => {
  it("finds a cluster by name and ignores unmanaged targets", () => {
    const clusters = [makeCluster("one"), makeCluster("two")];
    expect(findCluster(clusters, "two")).toBe(clusters[1]);
    expect(findCluster(clusters, "three")).toBeUndefined();
    expect(findCluster(clusters, null)).toBeUndefined();
  });
});
