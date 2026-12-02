import type { FC } from "react";
import { useState } from "react";
import type {
  MainTableHeader,
  MainTableRow,
} from "@canonical/react-components/dist/components/MainTable/MainTable";
import { Button, Icon, MainTable, Spinner } from "@canonical/react-components";
import { Link } from "react-router-dom";
import type { McmClusterLink } from "types/cluster-link";
import {
  CLUSTER_LINK_GROUP_SORT_COLUMN,
  groupGlobalClusterLinks,
} from "util/clusterLinks";
import getClusterLinkRow, {
  clusterLinkHeaders,
} from "components/cluster-links/ClusterLinkRow";

const groupColumns = [
  { className: "cluster-link-toggle" },
  { className: "cluster" },
];

interface Props {
  rows?: McmClusterLink[];
  isLoading: boolean;
  emptyMessage: string;
  onUpdateSort: (sortKey?: string | null) => void;
}

const GroupedClusterLinksTable: FC<Props> = ({
  rows = [],
  isLoading,
  emptyMessage,
  onUpdateSort,
}) => {
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  const headers: MainTableHeader[] = [
    {
      className: "cluster-link-toggle",
      "aria-label": "Expand or collapse cluster links",
    },
    {
      content: "Cluster",
      sortKey: CLUSTER_LINK_GROUP_SORT_COLUMN,
      className: "cluster",
      title: "Cluster",
    },
    ...clusterLinkHeaders,
  ];

  const toggleGroup = (clusterName: string): void => {
    setCollapsedGroups((prev) =>
      prev.includes(clusterName)
        ? prev.filter((name) => name !== clusterName)
        : [...prev, clusterName],
    );
  };

  const tableRows = groupGlobalClusterLinks(rows).flatMap(
    ({ sourceCluster, links }) => {
      const isCollapsed = collapsedGroups.includes(sourceCluster);
      const groupRow: MainTableRow = {
        key: `group-${sourceCluster}`,
        className: "cluster-link-group-row",
        columns: [
          {
            className: "cluster-link-toggle",
            content: (
              <Button
                appearance="base"
                dense
                className="u-no-margin--bottom u-no-padding"
                aria-label={`${
                  isCollapsed ? "Expand" : "Collapse"
                } links on ${sourceCluster}`}
                aria-expanded={!isCollapsed}
                onClick={() => {
                  toggleGroup(sourceCluster);
                }}
              >
                <Icon name={isCollapsed ? "chevron-right" : "chevron-down"} />
              </Button>
            ),
          },
          {
            className: "cluster-link-group-name",
            colSpan: headers.length - 1,
            title: sourceCluster,
            content: (
              <Link to={`/ui/cluster/${encodeURIComponent(sourceCluster)}`}>
                {sourceCluster}
              </Link>
            ),
          },
        ],
      };

      return [
        groupRow,
        ...(isCollapsed
          ? []
          : links.map((clusterLink) => {
              const row = getClusterLinkRow(clusterLink);
              return {
                ...row,
                columns: [...groupColumns, ...row.columns],
              };
            })),
      ];
    },
  );

  return (
    <MainTable
      id="cluster-link-table"
      className="cluster-link-table"
      aria-label="Cluster links"
      responsive
      sortable
      // The full list is already sorted before pagination.
      sortFunction={() => 0}
      onUpdateSort={onUpdateSort}
      headers={headers}
      rows={tableRows}
      emptyStateMsg={
        isLoading ? (
          <Spinner className="u-loader" text="Loading cluster links..." />
        ) : (
          emptyMessage
        )
      }
    />
  );
};

export default GroupedClusterLinksTable;
