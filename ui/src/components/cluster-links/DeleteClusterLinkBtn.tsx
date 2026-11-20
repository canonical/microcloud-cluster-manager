import {
  ConfirmationButton,
  useToastNotification,
} from "@canonical/react-components";
import { useQueryClient } from "@tanstack/react-query";
import { deleteClusterLink } from "api/cluster-links";
import type { FC } from "react";
import { useState } from "react";
import DsIcon from "components/DsIcon";
import ClusterLinkTargetCheckbox from "components/cluster-links/ClusterLinkTargetCheckbox";
import { useClusters } from "context/useClusters";
import type { McmClusterLink } from "types/cluster-link";
import {
  canCleanUpTarget,
  clusterLinkTargetPendingMessage,
  findCluster,
  hasTargetCleanup,
  invalidateClusterIdentityQueries,
  invalidateClusterLinkQueries,
  isBidirectional,
  isClusterLinkTargetPending,
} from "util/clusterLinks";

interface Props {
  clusterLink: McmClusterLink;
}

const DeleteClusterLinkBtn: FC<Props> = ({ clusterLink }) => {
  const { link, source_cluster: source, target_cluster } = clusterLink;
  const { data: clusters = [] } = useClusters();
  const target = findCluster(clusters, target_cluster);
  const queryClient = useQueryClient();
  const toastNotification = useToastNotification();
  const [isLoading, setLoading] = useState(false);
  const [deleteBothEnds, setDeleteBothEnds] = useState(true);
  const targetPending = isClusterLinkTargetPending(clusterLink);
  const canCleanTarget = canCleanUpTarget(clusterLink, target);
  const targetToClean = deleteBothEnds && canCleanTarget ? target : undefined;
  const cleanupTarget = !!targetToClean;
  const bidirectional = isBidirectional(link.type);

  const handleDelete = async (): Promise<void> => {
    setLoading(true);
    try {
      await deleteClusterLink(source, link.name, cleanupTarget);
      toastNotification.success(
        targetToClean && bidirectional ? (
          <>
            Deleted cluster link between <strong>{source}</strong> and{" "}
            <strong>{targetToClean.name}</strong>.
          </>
        ) : (
          <>
            Deleted cluster link <strong>{link.name}</strong>.
          </>
        ),
      );
    } catch (error) {
      toastNotification.failure(
        `Unable to delete cluster link ${link.name}.`,
        error,
      );
    } finally {
      // The reverse link's state can change after a source-only deletion.
      const linkClusters =
        target_cluster && bidirectional ? [source, target_cluster] : [source];
      const refresh = [
        invalidateClusterLinkQueries(queryClient, ...linkClusters),
      ];
      if (bidirectional) {
        refresh.push(
          invalidateClusterIdentityQueries(queryClient, source, true),
        );
      }
      if (targetToClean) {
        refresh.push(
          invalidateClusterIdentityQueries(
            queryClient,
            targetToClean.name,
            true,
          ),
        );
      }
      await Promise.all(refresh);
      setDeleteBothEnds(true);
      setLoading(false);
    }
  };

  return (
    <ConfirmationButton
      appearance="base"
      className="u-no-margin--bottom has-icon"
      loading={isLoading}
      aria-label={`Delete cluster link ${link.name}`}
      onHoverText="Delete"
      confirmationModalProps={{
        title: "Delete cluster link",
        children: (
          <>
            <p>
              This will permanently delete cluster link{" "}
              <strong>{link.name}</strong>. This action cannot be undone.
            </p>
            {hasTargetCleanup(link.type) &&
              (canCleanTarget || targetPending ? (
                <ClusterLinkTargetCheckbox
                  id="delete-cluster-link-both-ends"
                  label={
                    bidirectional
                      ? "Delete links on both source and target cluster"
                      : "Also delete identity on the target cluster"
                  }
                  unavailableReason={
                    targetPending ? clusterLinkTargetPendingMessage : undefined
                  }
                  checked={!targetPending && deleteBothEnds}
                  disabled={targetPending}
                  onChange={() => {
                    setDeleteBothEnds((value) => !value);
                  }}
                />
              ) : (
                <p>
                  Only this side of the link is removed. The linked cluster must
                  be cleaned up separately.
                </p>
              ))}
          </>
        ),
        confirmButtonLabel: "Delete",
        close: () => {
          setDeleteBothEnds(true);
        },
        onConfirm: () => void handleDelete(),
      }}
      shiftClickEnabled
    >
      <DsIcon icon="delete" />
    </ConfirmationButton>
  );
};

export default DeleteClusterLinkBtn;
