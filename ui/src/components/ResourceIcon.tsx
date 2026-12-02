import type { IconName } from "@canonical/ds-assets";
import type { FC } from "react";
import DsIcon from "components/DsIcon";

export type ResourceIconType =
  | "cluster"
  | "cluster-link-bidirectional"
  | "cluster-link-unidirectional"
  | "cluster-link-public"
  | "cluster-link";

const dsResourceIcons: Record<ResourceIconType, IconName> = {
  cluster: "cluster-host",
  "cluster-link-bidirectional": "swap",
  "cluster-link-unidirectional": "arrow-right",
  "cluster-link-public": "exposed",
  "cluster-link": "applications",
};

interface Props {
  type: ResourceIconType;
  className?: string;
}

const ResourceIcon: FC<Props> = ({ type, className }) => {
  return <DsIcon icon={dsResourceIcons[type]} className={className} />;
};

export default ResourceIcon;
