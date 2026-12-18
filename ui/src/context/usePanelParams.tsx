import { useSearchParams } from "react-router-dom";

export interface PanelHelper {
  panel: string | null;
  cluster: string | null;
  clusters: string | null;
  focusField: string | null;
  clusterLink: string | null;
  clear: () => void;
  openEnrollCluster: () => void;
  openConfigureCluster: (cluster?: string, focusField?: string) => void;
  openCreateClusterLink: (cluster?: string) => void;
  openEditClusterLink: (cluster: string, link: string) => void;
  openCreateReplication: (cluster: string) => void;
  openBulkConfigureCluster: (clusterNames: string[]) => void;
}

export const panels = {
  enrollCluster: "enroll-cluster",
  configureCluster: "configure-cluster",
  createClusterLink: "create-cluster-link",
  editClusterLink: "edit-cluster-link",
  createReplication: "create-replication",
  bulkConfigureCluster: "configure-cluster-bulk",
};

type ParamMap = Record<string, string>;

const deletePanelParams = (params: URLSearchParams): void => {
  params.delete("panel");
  params.delete("cluster");
  params.delete("clusters");
  params.delete("focusField");
  params.delete("clusterLink");
};

const usePanelParams = (): PanelHelper => {
  const [params, setParams] = useSearchParams();

  const craftResizeEvent = () => {
    setTimeout(() => window.dispatchEvent(new Event("resize")), 100);
  };

  const setPanelParams = (panel: string, args: ParamMap = {}) => {
    // keep the search params of the list behind the panel e.g. params from the search bar
    const newParams = new URLSearchParams(params);
    deletePanelParams(newParams);
    newParams.set("panel", panel);
    for (const [key, value] of Object.entries(args)) {
      if (value) {
        newParams.set(key, value);
      }
    }
    setParams(newParams);
    craftResizeEvent();
  };

  const clearParams = () => {
    const newParams = new URLSearchParams(params);
    // we only want to remove search params set when opening the panel
    // pre-existing search params should be kept e.g. params from the search bar
    deletePanelParams(newParams);
    setParams(newParams);
    craftResizeEvent();
  };

  return {
    panel: params.get("panel"),
    cluster: params.get("cluster"),
    clusters: params.get("clusters"),
    focusField: params.get("focusField"),
    clusterLink: params.get("clusterLink"),

    clear: () => {
      clearParams();
    },

    openEnrollCluster: () => {
      setPanelParams(panels.enrollCluster);
    },

    openConfigureCluster: (cluster?: string, focusField?: string) => {
      const params = { cluster: cluster || "", focusField: focusField || "" };
      setPanelParams(panels.configureCluster, params);
    },

    openCreateClusterLink: (cluster?: string) => {
      const params = { cluster: cluster || "" };
      setPanelParams(panels.createClusterLink, params);
    },

    openEditClusterLink: (cluster: string, link: string) => {
      setPanelParams(panels.editClusterLink, { cluster, clusterLink: link });
    },

    openCreateReplication: (cluster: string) => {
      setPanelParams(panels.createReplication, { cluster });
    },

    openBulkConfigureCluster: (clusterNames: string[]) => {
      setPanelParams(panels.bulkConfigureCluster, {
        clusters: clusterNames.join(","),
      });
    },
  };
};

export default usePanelParams;
