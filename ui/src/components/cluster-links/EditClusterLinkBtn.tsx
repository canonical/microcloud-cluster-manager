import { Button, Icon } from "@canonical/react-components";
import type { FC } from "react";
import usePanelParams from "context/usePanelParams";
import type { McmClusterLink } from "types/cluster-link";

interface Props {
  clusterLink: McmClusterLink;
  hasLabel?: boolean;
}

const EditClusterLinkBtn: FC<Props> = ({ clusterLink, hasLabel = true }) => {
  const panelParams = usePanelParams();
  const { source_cluster, link } = clusterLink;

  return (
    <Button
      appearance={hasLabel ? "default" : "base"}
      className="u-no-margin--bottom"
      hasIcon
      title={hasLabel ? undefined : "Edit"}
      aria-label={hasLabel ? undefined : `Edit cluster link ${link.name}`}
      onClick={() => {
        panelParams.openEditClusterLink(source_cluster, link.name);
      }}
    >
      <Icon name="edit" />
      {hasLabel && <span>Edit</span>}
    </Button>
  );
};

export default EditClusterLinkBtn;
