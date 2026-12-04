import { MainTable, TablePagination } from "@canonical/react-components";
import type { FC } from "react";
import useSortTableData from "context/useSortTableData";
import getClusterLinkRow, {
  clusterLinkHeaders,
} from "components/cluster-links/ClusterLinkRow";
import type { ResolvedClusterLink } from "types/cluster";

interface Props {
  clusterLinks: ResolvedClusterLink[];
}

const ClusterLinksTable: FC<Props> = ({ clusterLinks }) => {
  const { rows: sortedRows, updateSort } = useSortTableData({
    rows: clusterLinks.map(getClusterLinkRow),
  });

  return (
    <>
      <h2 className="p-heading--4 u-no-padding--top">Cluster link details</h2>
      <TablePagination
        data={sortedRows}
        id="cluster-links-pagination"
        itemName="link"
        className="u-no-margin--top u-no-margin--bottom"
        aria-label="Table pagination control"
        pageLimits={[10, 25, 50]}
        position="below"
      >
        <MainTable
          id="cluster-links-table"
          className="cluster-links-table u-no-margin--bottom"
          responsive
          expanding={false}
          sortable
          headers={clusterLinkHeaders}
          rows={sortedRows}
          onUpdateSort={updateSort}
        />
      </TablePagination>
    </>
  );
};

export default ClusterLinksTable;
