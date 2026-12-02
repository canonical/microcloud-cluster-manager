import { Icon, Tooltip } from "@canonical/react-components";
import type {
  MainTableHeader,
  MainTableRow,
} from "@canonical/react-components/dist/components/MainTable/MainTable";
import { Link } from "react-router-dom";
import type { McmClusterLink } from "types/cluster-link";
import {
  getClusterLinkId,
  getClusterLinkSortData,
  isClusterLinkTargetPending,
} from "util/clusterLinks";
import ClusterLinkTypeChip from "components/cluster-links/ClusterLinkTypeChip";
import ClusterRichChip from "pages/clusters/ClusterRichChip";
import ActionsList from "components/ActionsList";
import EditClusterLinkBtn from "components/cluster-links/EditClusterLinkBtn";
import DeleteClusterLinkBtn from "components/cluster-links/DeleteClusterLinkBtn";
import ClusterLinkAddressesCell from "./ClusterLinkAddressesCell";
import ClusterLinkUsedByCell from "./ClusterLinkUsedByCell";

export const clusterLinkHeaders: MainTableHeader[] = [
  {
    content: "Link name",
    sortKey: "name",
    className: "name",
    title: "Link name",
  },
  {
    content: "Link type",
    sortKey: "type",
    className: "type",
    title: "Link type",
  },
  {
    content: "Target",
    sortKey: "target",
    className: "target",
    title: "Target",
  },
  {
    content: "Description",
    sortKey: "description",
    className: "description",
    title: "Description",
  },
  {
    content: (
      <>
        Used by{" "}
        <Tooltip message="Number of replicators, image registries, and projects using the cluster link. Open the count to see details.">
          <Icon
            name="help"
            className="u-text--muted cluster-link-used-by-help"
          />
        </Tooltip>
      </>
    ),
    sortKey: "usedBy",
    className: "used-by u-align--right",
    title: "Used by",
  },
  {
    content: "Addresses",
    sortKey: "addresses",
    className: "addresses",
    title: "Addresses",
  },
  {
    content: "",
    "aria-label": "Actions",
    className: "u-align--right actions",
  },
];

const getClusterLinkRow = (
  clusterLink: McmClusterLink,
): MainTableRow & {
  columns: NonNullable<MainTableRow["columns"]>;
} => {
  const id = getClusterLinkId(clusterLink);
  const targetPending = isClusterLinkTargetPending(clusterLink);
  return {
    key: id,
    className: "cluster-link-row",
    sortData: getClusterLinkSortData(clusterLink),
    columns: [
      {
        role: "rowheader",
        className: "name",
        title: clusterLink.link.name,
        content: (
          <>
            <Link
              to={`/ui/cluster/${encodeURIComponent(clusterLink.source_cluster)}/cluster-links`}
              className="u-truncate"
            >
              {clusterLink.link.name}
            </Link>
          </>
        ),
      },
      {
        className: "type",
        title: clusterLink.link.type,
        "aria-label": "Link type",
        content: <ClusterLinkTypeChip type={clusterLink.link.type} />,
      },
      {
        className: "target",
        content: (
          <>
            {clusterLink.target_cluster ? (
              <ClusterRichChip
                clusterName={clusterLink.target_cluster}
                hasTitle={false}
              />
            ) : (
              <Tooltip
                message={
                  targetPending
                    ? "LXD hasn’t recorded the target cluster’s UUID in the link yet. LXD attempts to refresh the link every 24 hours."
                    : "The target cluster could not be identified."
                }
                position="right"
                tooltipClassName="cluster-link-target-tooltip"
              >
                <span tabIndex={0}>
                  unknown
                  <Icon
                    name="help"
                    className="u-text--muted cluster-link-unknown-target-icon"
                  />
                </span>
              </Tooltip>
            )}
          </>
        ),
      },
      {
        className: "description",
        title: clusterLink.link.description,
        content: clusterLink.link.description ? (
          <div className="cluster-link-description">
            {clusterLink.link.description}
          </div>
        ) : (
          "–"
        ),
      },
      {
        className: "used-by u-align--right",
        content: <ClusterLinkUsedByCell clusterLink={clusterLink} />,
      },
      {
        className: "addresses",
        content: <ClusterLinkAddressesCell clusterLink={clusterLink} />,
      },
      {
        className: "u-align--right actions",
        hasOverflow: true,
        content: (
          <ActionsList
            items={[
              <EditClusterLinkBtn
                clusterLink={clusterLink}
                hasLabel={false}
                key="edit"
              />,
              <DeleteClusterLinkBtn clusterLink={clusterLink} key="delete" />,
            ]}
          />
        ),
      },
    ],
  };
};

export default getClusterLinkRow;
