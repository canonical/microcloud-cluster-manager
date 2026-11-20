import { useEffect, useRef, useState, type FC, type ReactNode } from "react";
import {
  ActionButton,
  Button,
  failure,
  Notification,
  Row,
  ScrollableContainer,
  SidePanel,
  Spinner,
  useNotify,
  useToastNotification,
  type NotificationType,
} from "@canonical/react-components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { updateIdentity } from "api/auth-identities";
import { fetchClusterLinks, updateClusterLink } from "api/cluster-links";
import { fetchClusterCertificateFingerprint } from "api/clusters";
import { useAuthGroups } from "context/useAuthGroups";
import { useClusterIdentities } from "context/useClusterIdentities";
import { useClusterLinks } from "context/useClusterLinks";
import { useCluster, useClusters } from "context/useClusters";
import usePanelParams from "context/usePanelParams";
import { queryKeys } from "util/queryKeys";
import ClusterLinkForm from "components/forms/ClusterLinkForm";
import NotificationRow from "components/NotificationRow";
import ClusterLinkAuthGroupsSection from "pages/clusters/ClusterLinkAuthGroupsSection";
import ClusterLinkRichChip from "pages/clusters/ClusterLinkRichChip";
import { useFormik } from "formik";
import type { McmClusterLink } from "types/cluster-link";
import type { LxdIdentity } from "types/permissions";
import {
  clusterLinkTargetPendingMessage,
  findCluster,
  findClusterLinkIdentity,
  invalidateClusterIdentityQueries,
  invalidateClusterLinkQueries,
  isBidirectional,
  isClusterLinkTargetPending,
  isUnidirectional,
} from "util/clusterLinks";
import { areSameArrays } from "util/helpers";

interface EditClusterLinkFormValues {
  description: string;
  applyDescriptionToBoth: boolean;
  sourceAuthGroups?: string[];
  targetAuthGroups?: string[];
}

const EditClusterLinkPanel: FC = () => {
  const panelParams = usePanelParams();
  const notify = useNotify();
  const clusterName = panelParams.cluster ?? "";
  const linkName = panelParams.clusterLink ?? "";
  const { data: cluster } = useCluster(clusterName);
  const {
    data: linkList,
    isLoading: isLinksLoading,
    error: linksError,
  } = useClusterLinks(clusterName);
  const { data: clusters = [] } = useClusters();
  const clusterLink = linkList?.cluster_links.find(
    ({ link }) => link.name === linkName,
  );
  const link = clusterLink?.link;
  const targetPending =
    !!clusterLink && isClusterLinkTargetPending(clusterLink);
  const toastNotify = useToastNotification();
  const [error, setError] = useState<NotificationType | null>(null);
  const [editedAuthGroups, setEditedAuthGroups] = useState({
    source: false,
    target: false,
  });
  const queryClient = useQueryClient();
  const initializedLink = useRef<string | null>(null);
  const targetCluster = findCluster(
    clusters,
    clusterLink?.target_cluster ?? null,
  );
  const bidirectional = !!cluster && !!link && isBidirectional(link.type);
  const canAttemptBidirectionalDescriptionUpdate =
    !!cluster?.cluster_uuid &&
    !!targetCluster?.tunnel_registered &&
    !!targetCluster.cluster_uuid &&
    link?.config?.["volatile.uuid"] === targetCluster.cluster_uuid;
  let updateBothUnavailableReason: string | undefined;
  if (targetPending) {
    updateBothUnavailableReason = clusterLinkTargetPendingMessage;
  } else if (!canAttemptBidirectionalDescriptionUpdate) {
    updateBothUnavailableReason =
      "Updating both links requires enrolled clusters and a registered target tunnel.";
  }
  const hasAuthGroups =
    !!cluster && !!link && (bidirectional || isUnidirectional(link.type));
  const targetClusterName = clusterLink?.target_cluster ?? "";
  const canLoadTargetAuthData =
    hasAuthGroups && !targetPending && !!targetCluster?.tunnel_registered;
  let targetAuthGroupsUnavailableReason: string | undefined;
  if (targetPending) {
    targetAuthGroupsUnavailableReason = clusterLinkTargetPendingMessage;
  } else if (!canLoadTargetAuthData) {
    targetAuthGroupsUnavailableReason =
      "Editing auth groups requires an enrolled target cluster and a registered target tunnel.";
  }

  const sourceIdentities = useClusterIdentities(clusterName, bidirectional);
  const targetIdentities = useClusterIdentities(
    targetClusterName,
    canLoadTargetAuthData,
  );
  const fingerprint = useQuery({
    queryKey: [queryKeys.clusters, "certificate-fingerprint", clusterName],
    queryFn: async () => fetchClusterCertificateFingerprint(clusterName),
    enabled: canLoadTargetAuthData,
  });

  const sourceIdentity = sourceIdentities.data?.find(
    (identity) =>
      identity.name === linkName &&
      identity.authentication_method === "tls" &&
      identity.type === "Cluster link certificate",
  );
  const targetIdentity =
    targetIdentities.data && fingerprint.data
      ? findClusterLinkIdentity(targetIdentities.data, fingerprint.data)
      : undefined;
  const sourceIdentityError =
    sourceIdentities.error ??
    (sourceIdentities.isSuccess && !sourceIdentity
      ? new Error(
          `No active TLS identity found for cluster link "${linkName}" on ${clusterName}.`,
        )
      : null);
  const targetIdentityError =
    fingerprint.error ??
    targetIdentities.error ??
    (fingerprint.isSuccess && targetIdentities.isSuccess && !targetIdentity
      ? new Error(
          `No active TLS identity for ${clusterName} found on ${targetClusterName}.`,
        )
      : null);

  const saveIdentity = async (
    cluster: string,
    identity: LxdIdentity,
  ): Promise<void> => {
    try {
      await updateIdentity(cluster, identity);
      queryClient.setQueryData<LxdIdentity[]>(
        [queryKeys.clusters, queryKeys.identities, cluster],
        (identities) =>
          identities?.map((item) =>
            item.id === identity.id &&
            item.authentication_method === identity.authentication_method
              ? identity
              : item,
          ),
      );
    } finally {
      void invalidateClusterIdentityQueries(queryClient, cluster, true);
    }
  };

  const sourceAuthGroupsQuery = useAuthGroups(clusterName, bidirectional);
  const targetAuthGroupsQuery = useAuthGroups(
    targetClusterName,
    canLoadTargetAuthData,
  );

  const closePanel = () => {
    panelParams.clear();
    notify.clear();
  };

  const formik = useFormik<EditClusterLinkFormValues>({
    initialValues: {
      description: link?.description ?? "",
      applyDescriptionToBoth: false,
      sourceAuthGroups: sourceIdentity
        ? (sourceIdentity.groups ?? [])
        : undefined,
      targetAuthGroups: targetIdentity
        ? (targetIdentity.groups ?? [])
        : undefined,
    },
    onSubmit: async (values) => {
      setError(null);
      const linkClusters: string[] = [];
      const savedUpdates: string[] = [];
      let operation = "cluster link update";
      const updateBoth = bidirectional && values.applyDescriptionToBoth;
      const sourceGroupsChanged =
        bidirectional &&
        editedAuthGroups.source &&
        values.sourceAuthGroups !== undefined &&
        !areSameArrays(values.sourceAuthGroups, sourceIdentity?.groups ?? []);
      const targetGroupsChanged =
        hasAuthGroups &&
        editedAuthGroups.target &&
        values.targetAuthGroups !== undefined &&
        !areSameArrays(values.targetAuthGroups, targetIdentity?.groups ?? []);
      const recordSuccess = (label: string, message: ReactNode): void => {
        savedUpdates.push(label);
        toastNotify.success(message);
        if (savedUpdates.length === 2 && !toastNotify.isListView) {
          toastNotify.toggleListView();
        }
      };

      try {
        if (!cluster || !link) {
          throw new Error("Load the cluster link before saving changes.");
        }
        if (
          sourceGroupsChanged &&
          (!sourceIdentity ||
            sourceIdentityError ||
            !sourceAuthGroupsQuery.isSuccess)
        ) {
          throw new Error(
            "Load the source identity and auth groups before changing source auth groups.",
          );
        }
        if (
          targetGroupsChanged &&
          (!canLoadTargetAuthData ||
            !targetIdentity ||
            targetIdentityError ||
            !targetAuthGroupsQuery.isSuccess)
        ) {
          throw new Error(
            "Load the target identity and auth groups before changing target auth groups.",
          );
        }

        let reverseLink: McmClusterLink | undefined;
        if (updateBoth) {
          if (!targetCluster || !canAttemptBidirectionalDescriptionUpdate) {
            throw new Error(updateBothUnavailableReason);
          }
          const { cluster_links: targetLinks } = await fetchClusterLinks(
            targetCluster.name,
          );
          const reverseLinks = targetLinks.filter(
            ({ link }) =>
              isBidirectional(link.type) &&
              link.config?.["volatile.uuid"] === cluster.cluster_uuid,
          );
          if (reverseLinks.length !== 1) {
            throw new Error(
              `Could not identify a unique reverse link on ${targetCluster.name} for ${cluster.name}.`,
            );
          }
          reverseLink = reverseLinks[0];
        }

        operation = "source description update";
        linkClusters.push(clusterName);
        await updateClusterLink(
          clusterName,
          linkName,
          JSON.stringify({
            description: values.description,
            config: link.config,
          }),
        );
        recordSuccess(
          "Source description",
          <>
            Cluster link{" "}
            <ClusterLinkRichChip
              clusterLinkName={link.name}
              clusterLinkType={link.type}
              cluster={clusterName}
            />{" "}
            on <b>{clusterName}</b> saved.
          </>,
        );

        if (reverseLink && targetCluster) {
          operation = "target description update";
          linkClusters.push(targetCluster.name);
          await updateClusterLink(
            targetCluster.name,
            reverseLink.link.name,
            JSON.stringify({
              description: values.description,
              config: reverseLink.link.config,
            }),
          );
          recordSuccess(
            "Target description",
            <>
              Cluster link <b>{reverseLink.link.name}</b> on{" "}
              <b>{targetCluster.name}</b> saved.
            </>,
          );
        }

        if (
          sourceGroupsChanged &&
          sourceIdentity &&
          values.sourceAuthGroups !== undefined
        ) {
          operation = "source auth groups update";
          const identity = {
            ...sourceIdentity,
            groups: values.sourceAuthGroups,
          };
          await saveIdentity(clusterName, identity);
          recordSuccess(
            "Source auth groups",
            <>
              Source auth groups for cluster link <b>{linkName}</b> on{" "}
              <b>{clusterName}</b> saved.
            </>,
          );
        }
        if (
          targetGroupsChanged &&
          targetIdentity &&
          values.targetAuthGroups !== undefined
        ) {
          operation = "target auth groups update";
          const identity = {
            ...targetIdentity,
            groups: values.targetAuthGroups,
          };
          await saveIdentity(targetClusterName, identity);
          recordSuccess(
            "Target auth groups",
            <>
              Target auth groups for cluster link <b>{linkName}</b> on{" "}
              <b>{targetClusterName}</b> saved.
            </>,
          );
        }
        closePanel();
      } catch (e) {
        setError(
          failure(
            savedUpdates.length
              ? `${savedUpdates.join(", ")} saved, but ${operation} failed`
              : "Cluster link update failed",
            e,
          ),
        );
      } finally {
        if (linkClusters.length > 0) {
          void invalidateClusterLinkQueries(queryClient, ...linkClusters);
        }
      }
    },
  });

  useEffect(() => {
    if (!cluster || !link) {
      if (initializedLink.current !== null) {
        setError(null);
      }
      initializedLink.current = null;
      return;
    }
    const key = `${cluster.name}/${link.name}`;
    if (initializedLink.current === key) {
      return;
    }
    initializedLink.current = key;
    formik.resetForm({
      values: {
        description: link.description ?? "",
        applyDescriptionToBoth: false,
        sourceAuthGroups: sourceIdentity
          ? (sourceIdentity.groups ?? [])
          : undefined,
        targetAuthGroups: targetIdentity
          ? (targetIdentity.groups ?? [])
          : undefined,
      },
    });
    setEditedAuthGroups({ source: false, target: false });
    setError(null);
  }, [cluster, link, formik.resetForm, sourceIdentity, targetIdentity]);

  useEffect(() => {
    if (
      formik.values.sourceAuthGroups === undefined &&
      sourceIdentity &&
      !sourceIdentityError
    ) {
      void formik.setFieldValue(
        "sourceAuthGroups",
        sourceIdentity.groups ?? [],
        false,
      );
    }
    if (
      formik.values.targetAuthGroups === undefined &&
      targetIdentity &&
      !targetIdentityError
    ) {
      void formik.setFieldValue(
        "targetAuthGroups",
        targetIdentity.groups ?? [],
        false,
      );
    }
  }, [
    formik.values.sourceAuthGroups,
    formik.values.targetAuthGroups,
    formik.setFieldValue,
    sourceIdentityError,
    sourceIdentity,
    targetIdentityError,
    targetIdentity,
  ]);

  if (!cluster) {
    return null;
  }

  return (
    <SidePanel>
      <SidePanel.Header>
        <SidePanel.HeaderTitle>Edit cluster link</SidePanel.HeaderTitle>
      </SidePanel.Header>
      {link && <NotificationRow className="u-no-padding" />}
      <Row className="u-no-padding">
        {error && (
          <Notification
            title={error.title}
            severity="negative"
            onDismiss={() => {
              setError(null);
            }}
          >
            {error.message}
          </Notification>
        )}
      </Row>
      <SidePanel.Content
        className={link ? "u-no-padding edit-cluster-link-panel" : undefined}
      >
        {link ? (
          <ScrollableContainer
            dependencies={[
              notify.notification,
              error,
              sourceIdentity,
              targetIdentity,
              sourceAuthGroupsQuery.data,
              targetAuthGroupsQuery.data,
              formik.values.sourceAuthGroups,
              formik.values.targetAuthGroups,
            ]}
            belowIds={["panel-footer"]}
          >
            <ClusterLinkForm
              mode="edit"
              sourceClusterName={cluster.name}
              targetClusterName={targetClusterName}
              type={link.type}
              name={link.name}
              descriptionField={formik.getFieldProps("description")}
              disabled={formik.isSubmitting}
              updateBothUnavailableReason={updateBothUnavailableReason}
              applyDescriptionToBoth={formik.values.applyDescriptionToBoth}
              onApplyDescriptionToBothChange={() => {
                void formik.setFieldValue(
                  "applyDescriptionToBoth",
                  !formik.values.applyDescriptionToBoth,
                );
              }}
              onSubmit={(e) => {
                e.preventDefault();
                void formik.submitForm();
              }}
            >
              {hasAuthGroups && (
                <ClusterLinkAuthGroupsSection
                  target={{
                    clusterName: targetClusterName,
                    query: targetAuthGroupsQuery,
                    identityGroups: {
                      groups: targetIdentity?.groups ?? [],
                      error: targetIdentityError,
                      isPending:
                        fingerprint.isPending || targetIdentities.isPending,
                    },
                    unavailableReason: targetAuthGroupsUnavailableReason,
                    selectedGroups:
                      formik.values.targetAuthGroups ??
                      targetIdentity?.groups ??
                      [],
                    onChange: (groups) => {
                      setEditedAuthGroups((current) => ({
                        ...current,
                        target: true,
                      }));
                      void formik.setFieldValue("targetAuthGroups", groups);
                    },
                  }}
                  disabled={formik.isSubmitting}
                  {...(bidirectional
                    ? {
                        isBidirectional: true,
                        source: {
                          clusterName,
                          query: sourceAuthGroupsQuery,
                          identityGroups: {
                            groups: sourceIdentity?.groups ?? [],
                            error: sourceIdentityError,
                            isPending: sourceIdentities.isPending,
                          },
                          selectedGroups:
                            formik.values.sourceAuthGroups ??
                            sourceIdentity?.groups ??
                            [],
                          onChange: (groups: string[]) => {
                            setEditedAuthGroups((current) => ({
                              ...current,
                              source: true,
                            }));
                            void formik.setFieldValue(
                              "sourceAuthGroups",
                              groups,
                            );
                          },
                        },
                      }
                    : { isBidirectional: false })}
                />
              )}
            </ClusterLinkForm>
          </ScrollableContainer>
        ) : isLinksLoading ? (
          <Spinner text="Loading cluster link..." />
        ) : linksError ? (
          <Notification
            severity="negative"
            title="Failed to load cluster links"
          >
            {linksError.message}
          </Notification>
        ) : (
          <Notification severity="caution" title="Cluster link not found">
            {`"${linkName}" no longer exists on ${cluster.name}.`}
          </Notification>
        )}
      </SidePanel.Content>
      <SidePanel.Footer className="u-align--right">
        <Button
          appearance={link ? "base" : undefined}
          className="u-no-margin--bottom"
          onClick={closePanel}
        >
          {link ? "Cancel" : "Close"}
        </Button>
        {link && (
          <ActionButton
            appearance="positive"
            className="u-no-margin--bottom"
            loading={formik.isSubmitting}
            disabled={!formik.isValid || formik.isSubmitting}
            onClick={() => void formik.submitForm()}
          >
            Save
          </ActionButton>
        )}
      </SidePanel.Footer>
    </SidePanel>
  );
};

export default EditClusterLinkPanel;
