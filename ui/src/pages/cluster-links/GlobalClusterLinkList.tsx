import type { FC } from "react";
import {
  EmptyState,
  Notification,
  Row,
  ScrollableTable,
  TablePagination,
} from "@canonical/react-components";
import { useSearchParams } from "react-router-dom";
import CustomLayout from "components/CustomLayout";
import NotificationRow from "components/NotificationRow";
import PageHeader from "components/PageHeader";
import usePanelParams, { panels } from "context/usePanelParams";
import { useClusterLinks } from "context/useClusterLinks";
import { useTableSort } from "context/useSortTableData";
import { filterClusterLinks, sortGlobalClusterLinks } from "util/clusterLinks";
import CreateClusterLinkPanel from "components/cluster-links/CreateClusterLinkPanel";
import EditClusterLinkPanel from "components/cluster-links/EditClusterLinkPanel";
import ClusterLinkSearchFilter, {
  getClusterLinkFilters,
} from "components/cluster-links/ClusterLinkSearchFilter";
import GroupedClusterLinksTable from "pages/cluster-links/GroupedClusterLinksTable";
import CreateClusterLinkBtn from "components/cluster-links/CreateClusterLinkBtn";
import ResourceIcon from "components/ResourceIcon";

const GlobalClusterLinkList: FC = () => {
  const panelParams = usePanelParams();
  const [searchParams] = useSearchParams();

  const { data, error, isLoading } = useClusterLinks();
  const links = data?.cluster_links ?? [];
  const failedClusters = data?.errors ?? [];
  const hasLoadErrors = !!error || failedClusters.length > 0;
  const isCreating = panelParams.panel === panels.createClusterLink;
  const isEditing = panelParams.panel === panels.editClusterLink;
  const showNotificationRow = !isCreating && !isEditing;

  const filters = getClusterLinkFilters(searchParams);
  const hasFilters = filters.queries.length > 0 || filters.types.length > 0;

  // Sorted before pagination, so that the sort applies to all pages.
  const { sort, updateSort } = useTableSort();
  const sortedLinks = sortGlobalClusterLinks(
    filterClusterLinks(links, filters),
    sort.key,
    sort.direction,
  );

  const isEmptyState =
    links.length === 0 && !isLoading && !hasFilters && !hasLoadErrors;
  const emptyMessage = hasFilters
    ? "No cluster links found matching this search."
    : "No cluster links found on the clusters that responded.";

  return (
    <>
      <CustomLayout
        header={
          <PageHeader>
            <PageHeader.Left>
              <PageHeader.Title>Cluster links</PageHeader.Title>
              <PageHeader.Search>
                {!isEmptyState && <ClusterLinkSearchFilter />}
              </PageHeader.Search>
            </PageHeader.Left>
            <PageHeader.BaseActions>
              {!isEmptyState && (
                <div className="u-float-right">
                  <CreateClusterLinkBtn />
                </div>
              )}
            </PageHeader.BaseActions>
          </PageHeader>
        }
      >
        <Row>
          {hasLoadErrors && (
            <Notification
              severity="negative"
              title="Loading cluster links failed"
              messageElement="div"
            >
              {error && <p className="u-no-margin--bottom">{error.message}</p>}
              {failedClusters.map(({ cluster, error: clusterError }) => (
                <p key={cluster} className="u-no-margin--bottom">
                  {`Unable to load cluster links for ${cluster}: ${clusterError}`}
                </p>
              ))}
            </Notification>
          )}
          {showNotificationRow && <NotificationRow />}
          {isEmptyState ? (
            <div className="u-no-margin--top">
              <EmptyState
                className="empty-state"
                image={
                  <ResourceIcon
                    type="cluster-link"
                    className="empty-state-icon"
                  />
                }
                title="No cluster links found"
              >
                <p>
                  There are no cluster links. Create a cluster link to connect
                  two clusters.
                </p>
                <CreateClusterLinkBtn />
              </EmptyState>
            </div>
          ) : (
            <ScrollableTable
              dependencies={[links, error, failedClusters.length, isLoading]}
              tableId="cluster-link-table"
              belowIds={["status-bar", "pagination"]}
            >
              <TablePagination
                data={sortedLinks}
                id="pagination"
                itemName="cluster link"
                className="u-no-margin--bottom"
                aria-label="Table pagination control"
                pageLimits={[10, 20, 25, 50]}
                position="below"
              >
                <GroupedClusterLinksTable
                  isLoading={isLoading}
                  emptyMessage={data ? emptyMessage : ""}
                  onUpdateSort={updateSort}
                />
              </TablePagination>
            </ScrollableTable>
          )}
        </Row>
      </CustomLayout>
      {isCreating && <CreateClusterLinkPanel />}
      {isEditing && <EditClusterLinkPanel />}
    </>
  );
};

export default GlobalClusterLinkList;
