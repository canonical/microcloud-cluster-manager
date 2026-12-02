import { Tooltip } from "@canonical/react-components";
import type { FC } from "react";
import ResourceIcon from "components/ResourceIcon";
import { getLinkIconType, LINK_TYPES } from "util/clusterLinkTypes";
import type { ClusterLinkType } from "types/cluster-link";

interface Props {
  type: ClusterLinkType;
}

const ClusterLinkTypeChip: FC<Props> = ({ type }) => {
  const linkType = LINK_TYPES.find((t) => t.value === type);
  const label = linkType?.label ?? type;

  const chip = (
    <span className="p-chip is-readonly u-no-margin--bottom cluster-link-type-chip">
      <ResourceIcon
        type={getLinkIconType(type)}
        className="cluster-link-type-chip__icon"
      />
      <span className="p-chip__value">{label}</span>
    </span>
  );

  if (!linkType) {
    return chip;
  }

  return (
    <Tooltip
      message={linkType.description}
      position="right"
      tooltipClassName="cluster-link-type-tooltip"
    >
      {chip}
    </Tooltip>
  );
};

export default ClusterLinkTypeChip;
