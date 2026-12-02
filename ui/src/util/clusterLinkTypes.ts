import type { ResourceIconType } from "components/ResourceIcon";
import type { ClusterLinkType } from "types/cluster-link";

export const LINK_TYPES: {
  value: ClusterLinkType;
  label: string;
  description: string;
}[] = [
  {
    value: "bidirectional",
    label: "Bidirectional",
    description:
      "Connect two LXD clusters with access in both directions. Required for replication.",
  },
  {
    value: "unidirectional",
    label: "Unidirectional",
    description:
      "Access another LXD cluster without granting access in return. Often used to fetch images.",
  },
  {
    value: "public",
    label: "Public",
    description:
      "Access another LXD cluster without authentication or return access. Used for public image fetching and anonymous read access.",
  },
];

export const getLinkIconType = (type: ClusterLinkType): ResourceIconType => {
  switch (type) {
    case "public":
      return "cluster-link-public";
    case "unidirectional":
      return "cluster-link-unidirectional";
    default:
      return "cluster-link-bidirectional";
  }
};
