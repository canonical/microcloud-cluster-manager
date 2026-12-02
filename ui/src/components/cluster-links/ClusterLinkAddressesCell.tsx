import type { FC } from "react";
import { ContextualMenu } from "@canonical/react-components";
import type { McmClusterLink } from "types/cluster-link";
import { getLinkDisplayAddresses } from "util/clusterLinks";

interface Props {
  clusterLink: McmClusterLink;
}

const ClusterLinkAddressesCell: FC<Props> = ({ clusterLink }) => {
  const addresses = getLinkDisplayAddresses(clusterLink);
  return (
    <>
      {addresses.length === 0 ? (
        "unknown"
      ) : (
        <>
          <span className="u-truncate" title={addresses[0]}>
            {addresses[0]}
          </span>
          {addresses.length === 2 && (
            <span className="u-truncate" title={addresses[1]}>
              {addresses[1]}
            </span>
          )}
          {addresses.length > 2 && (
            <ContextualMenu
              position="right"
              toggleLabel={`+${addresses.length - 1}`}
              toggleAppearance="link"
              toggleClassName="u-no-margin--bottom"
              toggleProps={{
                "aria-label": `View more addresses for ${clusterLink.link.name}`,
              }}
              dropdownClassName="cluster-link-addresses-menu"
              dropdownProps={{
                "aria-label": `Addresses for ${clusterLink.link.name} on ${clusterLink.source_cluster}`,
              }}
            >
              <ul className="p-list u-no-margin--bottom">
                {addresses.map((address, index) => (
                  <li key={`${address}-${index}`}>{address}</li>
                ))}
              </ul>
            </ContextualMenu>
          )}
        </>
      )}
    </>
  );
};

export default ClusterLinkAddressesCell;
