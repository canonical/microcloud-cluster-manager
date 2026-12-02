import { type FC } from "react";
import { Spinner } from "@canonical/react-components";
import { Link } from "react-router-dom";
import { useClusterLinks } from "context/useClusterLinks";
import type { TooltipRow } from "components/RichTooltipRow";
import { RichTooltipTable } from "components/RichTooltipTable";
import ClusterLinkStatus from "./ClusterLinkStatus";

interface Props {
  cluster: string;
  clusterLinkName: string;
}

const ClusterLinkRichTooltip: FC<Props> = ({ cluster, clusterLinkName }) => {
  const { data, isLoading: isLinkLoading, error } = useClusterLinks(cluster);
  const clusterLink = data?.cluster_links.find(
    ({ link }) => link.name === clusterLinkName,
  );
  const link = clusterLink?.link;
  const targetCluster = clusterLink?.target_cluster;

  if (error) {
    return <span title={error.message}>Loading cluster link failed</span>;
  }

  if (!link && !isLinkLoading) {
    return <>Cluster link {clusterLinkName} not found</>;
  }

  let targetValue: TooltipRow["value"] = "-";

  if (isLinkLoading) {
    targetValue = <Spinner />;
  } else if (targetCluster) {
    targetValue = (
      <Link to={`/ui/cluster/${encodeURIComponent(targetCluster)}`}>
        {targetCluster}
      </Link>
    );
  }

  const rows: TooltipRow[] = [
    {
      title: "Cluster link",
      value: link ? (
        <Link to={`/ui/cluster/${encodeURIComponent(cluster)}/cluster-links`}>
          {clusterLinkName}
        </Link>
      ) : (
        <Spinner />
      ),
      valueTitle: clusterLinkName,
    },
    {
      title: "Status",
      value: clusterLink ? (
        <ClusterLinkStatus clusterLink={clusterLink} />
      ) : (
        "-"
      ),
      className: "status-row",
    },
    {
      title: "Description",
      value: link?.description || "-",
      valueTitle: link?.description || "",
    },
    {
      title: "Source",
      value: (
        <Link to={`/ui/cluster/${encodeURIComponent(cluster)}`}>{cluster}</Link>
      ),
    },
    {
      title: "Target",
      value: targetValue,
    },
  ];

  return (
    <RichTooltipTable rows={rows} className="cluster-link-rich-tooltip-table" />
  );
};

export default ClusterLinkRichTooltip;
