import { Button, Icon } from "@canonical/react-components";
import type { FC } from "react";
import classnames from "classnames";
import usePanelParams from "context/usePanelParams";

interface Props {
  clusterName: string;
  className?: string;
}

const CreateReplicationBtn: FC<Props> = ({ clusterName, className }) => {
  const panelParams = usePanelParams();

  return (
    <Button
      className={classnames("u-no-margin--bottom", className)}
      hasIcon
      onClick={() => {
        panelParams.openCreateReplication(clusterName);
      }}
    >
      <Icon name="copy" />
      <span>Create replication</span>
    </Button>
  );
};

export default CreateReplicationBtn;
