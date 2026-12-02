import type { Cluster } from "types/cluster";
import type { McmClusterLink } from "types/cluster-link";
import {
  canCleanUpTarget,
  findCluster,
  getClusterLinkId,
  filterClusterLinks,
  getLinkAddresses,
  getLinkDisplayAddresses,
  groupGlobalClusterLinks,
  sortGlobalClusterLinks,
} from "./clusterLinks";

const makeCluster = (name: string, tunnel_registered = true): Cluster =>
  ({ name, tunnel_registered }) as Cluster;

const makeLink = (
  name: string,
  overrides: Partial<McmClusterLink["link"]> = {},
  source_cluster = "source",
): McmClusterLink => ({
  link: { name, description: "", type: "bidirectional", ...overrides },
  source_cluster,
  target_cluster: null,
});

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
    expect(getClusterLinkId(makeLink("to-two", {}, "one"))).toBe("one/to-two");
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

describe("groupGlobalClusterLinks", () => {
  it("groups by source cluster in input order and omits empty groups", () => {
    const links = [
      makeLink("b-link", {}, "one"),
      makeLink("c-link", {}, "two"),
      makeLink("a-link", {}, "one"),
    ];

    const groups = groupGlobalClusterLinks(links);

    expect(groups.map((group) => group.sourceCluster)).toStrictEqual([
      "one",
      "two",
    ]);
    expect(groups[0].links.map(({ link }) => link.name)).toStrictEqual([
      "b-link",
      "a-link",
    ]);
  });
});

describe("sortGlobalClusterLinks", () => {
  const firstClusterLinks = Array.from({ length: 12 }, (_, index) =>
    makeLink(`link-${String(12 - index).padStart(2, "0")}`, {}, "alpha"),
  );
  const otherLink = makeLink("another-link", {}, "beta");
  const links = [...firstClusterLinks, otherLink];

  it("sorts within each cluster before taking the first page", () => {
    const sorted = sortGlobalClusterLinks(links, "name", "ascending");
    expect(sorted.slice(0, 10).map(({ link }) => link.name)).toEqual(
      firstClusterLinks
        .slice(2)
        .reverse()
        .map(({ link }) => link.name),
    );
    expect(sorted.slice(10)).toEqual([
      firstClusterLinks[1],
      firstClusterLinks[0],
      otherLink,
    ]);
    expect(sortGlobalClusterLinks(links, "name", "descending")).toEqual(links);
  });

  it("sorts source clusters without changing the order within a cluster", () => {
    expect(sortGlobalClusterLinks(links, "cluster", "descending")).toEqual([
      otherLink,
      ...firstClusterLinks,
    ]);
  });
});

describe("filterClusterLinks", () => {
  it("matches all search terms across link fields and any selected type", () => {
    const source = makeLink("Images", { type: "public" }, "alpha");
    const links = [
      source,
      makeLink("Images", {}, "alpha"),
      makeLink("Backup", { type: "public" }, "alpha"),
    ];
    expect(
      filterClusterLinks(links, {
        queries: ["ALPHA", "images"],
        types: ["public", "unidirectional"],
      }),
    ).toEqual([source]);
  });
});
