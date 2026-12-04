import {
  ActionButton,
  Button,
  Form,
  Input,
  ScrollableContainer,
  Select,
  SidePanel,
  useNotify,
  useToastNotification,
} from "@canonical/react-components";
import { useQueryClient } from "@tanstack/react-query";
import type { FC } from "react";
import { useFormik } from "formik";
import * as Yup from "yup";
import NotificationRow from "components/NotificationRow";
import PanelSection from "components/PanelSection";
import usePanelParams from "context/usePanelParams";
import { useProjects } from "context/useProjects";
import { useClusterLinks } from "context/useClusterLinks";
import { createReplication } from "api/replications";
import type { CreateReplicationFormValues } from "util/replication";
import { buildReplicationPost, getReplicationLinks } from "util/replication";
import { queryKeys } from "util/queryKeys";

const CreateReplicationPanel: FC = () => {
  const panelParams = usePanelParams();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const toastNotification = useToastNotification();

  const sourceCluster = panelParams.cluster ?? "";

  const projectsQuery = useProjects(sourceCluster);
  const linksQuery = useClusterLinks(sourceCluster);
  const projects = projectsQuery.data ?? [];
  const replicationLinks = getReplicationLinks(linksQuery.data ?? []);

  const closePanel = () => {
    panelParams.clear();
    notify.clear();
  };

  const getReplicaCluster = (linkName: string): string =>
    replicationLinks.find(({ link }) => link.name === linkName)
      ?.target_cluster ?? "";

  const handleSubmit = async (
    values: CreateReplicationFormValues,
  ): Promise<void> => {
    const replicaCluster = getReplicaCluster(values.clusterLink);
    const payload = buildReplicationPost(sourceCluster, replicaCluster, values);

    return createReplication(payload)
      .then((replication) => {
        toastNotification.success(
          <>
            Replication of project <b>{replication.project}</b> from{" "}
            <b>{replication.source_cluster}</b> to{" "}
            <b>{replication.replica_cluster}</b> created.
          </>,
        );
        closePanel();
      })
      .catch((error: Error) => {
        notify.failure("Failure creating replication.", error);
      })
      .finally(() => {
        void queryClient.invalidateQueries({
          queryKey: [queryKeys.clusters, sourceCluster],
        });
        void queryClient.invalidateQueries({
          queryKey: [queryKeys.clusters, replicaCluster],
        });
      });
  };

  const formik = useFormik<CreateReplicationFormValues>({
    initialValues: {
      project: "",
      clusterLink: "",
      replicatorName: "",
      replicatorDescription: "",
      schedule: "",
    },
    validationSchema: Yup.object().shape({
      project: Yup.string().required("Project is required"),
      clusterLink: Yup.string().required("Cluster link is required"),
      replicatorName: Yup.string()
        .trim()
        .required("Replicator name is required"),
    }),
    onSubmit: handleSubmit,
  });

  const replicaCluster = getReplicaCluster(formik.values.clusterLink);

  const getProjectOptions = () => {
    if (projectsQuery.isLoading) {
      return [{ label: "Loading projects...", value: "", disabled: true }];
    }
    if (projects.length === 0) {
      return [{ label: "No projects available", value: "", disabled: true }];
    }
    return [
      { label: "Select a project", value: "", disabled: true },
      ...projects.map((project) => ({
        label: project.replica_mode
          ? `${project.name} (already ${project.replica_mode})`
          : project.name,
        value: project.name,
        disabled: !!project.replica_mode,
      })),
    ];
  };

  const getLinkOptions = () => {
    if (linksQuery.isLoading) {
      return [{ label: "Loading cluster links...", value: "", disabled: true }];
    }
    if (replicationLinks.length === 0) {
      return [
        {
          label: "No bidirectional cluster links available",
          value: "",
          disabled: true,
        },
      ];
    }
    return [
      { label: "Select a cluster link", value: "", disabled: true },
      ...replicationLinks.map(({ link, target_cluster }) => ({
        label: `${link.name} (to ${target_cluster})`,
        value: link.name,
      })),
    ];
  };

  const isSubmitDisabled =
    formik.isSubmitting ||
    !formik.values.project ||
    !formik.values.clusterLink ||
    !replicaCluster ||
    !formik.values.replicatorName.trim();

  return (
    <SidePanel>
      <SidePanel.Header>
        <SidePanel.HeaderTitle>Create replication</SidePanel.HeaderTitle>
      </SidePanel.Header>
      <NotificationRow className="u-no-padding" />
      <SidePanel.Content className="u-no-padding">
        <ScrollableContainer
          dependencies={[notify.notification]}
          belowIds={["panel-footer"]}
        >
          <Form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void formik.submitForm();
            }}
          >
            <Input type="submit" hidden value="Hidden input" />
            <PanelSection header="Source" isFirst>
              <Input
                id="replication-source-cluster"
                type="text"
                label="Source cluster"
                value={sourceCluster}
                disabled
              />
              <Select
                id="replication-project"
                label="Project"
                required
                options={getProjectOptions()}
                disabled={formik.isSubmitting || projectsQuery.isLoading}
                error={
                  projectsQuery.error?.message ??
                  (formik.touched.project && formik.errors.project)
                }
                {...formik.getFieldProps("project")}
              />
              <Select
                id="replication-cluster-link"
                label="Cluster link"
                required
                help="Only bidirectional cluster links to a managed cluster can be used."
                options={getLinkOptions()}
                disabled={formik.isSubmitting || linksQuery.isLoading}
                error={
                  linksQuery.error?.message ??
                  (formik.touched.clusterLink && formik.errors.clusterLink)
                }
                {...formik.getFieldProps("clusterLink")}
              />
            </PanelSection>
            <PanelSection header="Replica">
              <Input
                id="replication-replica-cluster"
                type="text"
                label="Replica cluster"
                help="The target cluster of the selected cluster link."
                value={replicaCluster}
                placeholder="Select a cluster link"
                disabled
              />
            </PanelSection>
            <PanelSection header="Replicator">
              <Input
                id="replication-replicator-name"
                type="text"
                label="Name"
                required
                disabled={formik.isSubmitting}
                error={
                  formik.touched.replicatorName && formik.errors.replicatorName
                }
                {...formik.getFieldProps("replicatorName")}
              />
              <Input
                id="replication-replicator-description"
                type="text"
                label="Description"
                disabled={formik.isSubmitting}
                {...formik.getFieldProps("replicatorDescription")}
              />
              <Input
                id="replication-replicator-schedule"
                type="text"
                label="Schedule"
                placeholder="@daily"
                help="Optional cron expression, for example @hourly, @daily or 0 6 * * *."
                disabled={formik.isSubmitting}
                {...formik.getFieldProps("schedule")}
              />
            </PanelSection>
          </Form>
        </ScrollableContainer>
      </SidePanel.Content>
      <SidePanel.Footer className="u-align--right">
        <Button
          appearance="base"
          className="u-no-margin--bottom"
          onClick={closePanel}
          disabled={formik.isSubmitting}
        >
          Cancel
        </Button>
        <ActionButton
          appearance="positive"
          className="u-no-margin--bottom"
          loading={formik.isSubmitting}
          disabled={isSubmitDisabled}
          onClick={() => void formik.submitForm()}
        >
          Create
        </ActionButton>
      </SidePanel.Footer>
    </SidePanel>
  );
};

export default CreateReplicationPanel;
