import type { FC } from "react";
import { Spinner } from "@canonical/react-components";
import StatusIcon from "components/StatusIcon";
import { useClusterIdentities } from "context/useClusterIdentities";
import { useClusterLinkState } from "context/useClusterLinks";
import type { McmClusterLink, StatusCaption } from "types/cluster-link";
import { getClusterLinksStatus, getLinkIdentity } from "util/clusterLinks";
import type { StatusTone } from "util/statusColors";

interface Props {
  clusterLink: McmClusterLink;
}

const STATUS_ICONS: Record<StatusCaption, StatusTone> = {
  Reachable: "positive",
  Unreachable: "negative",
  Pending: "neutral",
};

const ClusterLinkStatus: FC<Props> = ({ clusterLink }) => {
  const { source_cluster, link } = clusterLink;
  const { data: state, isLoading } = useClusterLinkState(
    source_cluster,
    link.name,
  );
  const { data: identities = [] } = useClusterIdentities(source_cluster);

  if (isLoading) {
    return <Spinner className="status-spinner" />;
  }

  const identity = getLinkIdentity(identities, link.name);
  const status = getClusterLinksStatus(clusterLink, identity, state);

  return (
    <>
      <StatusIcon tone={STATUS_ICONS[status]} className="status-icon" />
      {status}
    </>
  );
};

export default ClusterLinkStatus;
