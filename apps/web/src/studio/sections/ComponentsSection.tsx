/** Every interface component in every state it can be in. */
import { useState } from "react";

import { StaticCard } from "../../cards/GameCard.js";
import { RESOURCE_ICONS } from "../../cards/icons.js";
import { useMessages } from "../../i18n/useMessages.js";
import {
  Badge,
  Button,
  IconButton,
  Select,
  Stepper,
  TextField,
  Toggle,
} from "../../ui/controls.js";
import { EmptyState, Loading, Panel, Skeleton, Tabs } from "../../ui/layout.js";
import { Dialog, useToast } from "../../ui/overlays.js";
import { ChatBubble, PlayerPlate, TurnTimer } from "../../ui/table.js";
import { useStudioMessages } from "../messages.js";

const GearIcon = () => (
  <svg viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" />
    <path
      d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const ChatIcon = () => (
  <svg viewBox="0 0 24 24">
    <path
      d="M4 5h16v11H9l-5 4Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

export function ComponentsSection() {
  const t = useMessages();
  const ts = useStudioMessages();
  const toast = useToast();
  const [dialog, setDialog] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [name, setName] = useState("");
  const [ready, setReady] = useState(true);
  const [color, setColor] = useState("crimson");
  const [give, setGive] = useState({ brick: 2, ore: 0 });

  return (
    <div className="section-stack">
      <Panel title={ts("components.buttons")}>
        <div className="demo-row">
          <Button variant="primary" size="lg">
            {ts("components.primary")}
          </Button>
          <Button>{ts("components.secondary")}</Button>
          <Button variant="quiet">{ts("components.quiet")}</Button>
          <Button variant="danger">{ts("components.danger")}</Button>
          <Button disabled>{ts("components.disabled")}</Button>
          <Button busy>{ts("components.busy")}</Button>
          <Button size="sm">{ts("components.secondary")}</Button>
        </div>
        <div className="demo-row">
          <IconButton label={t("sound.title")}>
            <GearIcon />
          </IconButton>
          <IconButton label={ts("components.tab.trade")}>
            <ChatIcon />
          </IconButton>
          <IconButton label={t("ui.close")} variant="quiet">
            ×
          </IconButton>
          <IconButton label={ts("components.disabled")} disabled>
            <GearIcon />
          </IconButton>
          <span className="demo-note">{ts("components.tooltipHint")}</span>
        </div>
        <div className="demo-row">
          <Badge>{ts("components.badgeNew")}</Badge>
          <Badge tone="parchment">3</Badge>
          <Badge tone="success">{ts("components.badgeReady")}</Badge>
          <Badge tone="danger">{ts("components.badgeWarn")}</Badge>
        </div>
      </Panel>

      <Panel title={ts("components.fields")}>
        <div className="demo-grid">
          <TextField
            label={ts("components.name")}
            hint={ts("components.nameHint")}
            value={name}
            required
            onChange={(event) => setName(event.target.value)}
            {...(name === "" ? { error: ts("components.nameError") } : {})}
          />
          <Select
            label={ts("components.color")}
            value={color}
            onChange={(event) => setColor(event.target.value)}
            options={(["crimson", "cobalt", "amber", "ivory"] as const).map((value) => ({
              value,
              label: t(`color.${value}`),
            }))}
          />
          <div className="demo-column">
            <Toggle label={ts("components.ready")} checked={ready} onChange={setReady} />
            <Toggle
              label={ts("components.disabled")}
              checked={false}
              onChange={() => {}}
              disabled
            />
          </div>
          <div className="demo-column" role="group" aria-label={ts("components.give")}>
            <span className="field-label">{ts("components.give")}</span>
            <Stepper
              name={t("resource.brick")}
              value={give.brick}
              max={4}
              icon={RESOURCE_ICONS.brick}
              onChange={(brick) => setGive({ ...give, brick })}
            />
            <Stepper
              name={t("resource.ore")}
              value={give.ore}
              max={3}
              icon={RESOURCE_ICONS.ore}
              onChange={(ore) => setGive({ ...give, ore })}
            />
          </div>
        </div>
        <Tabs
          label={ts("components.tabs")}
          items={(["trade", "build", "cards"] as const).map((value) => ({
            value,
            label: ts(`components.tab.${value}`),
            content: <p className="demo-note">{ts(`components.tabBody.${value}`)}</p>,
          }))}
        />
      </Panel>

      <Panel title={ts("components.overlays")}>
        <div className="demo-row">
          <Button onClick={() => setDialog(true)}>{ts("components.openDialog")}</Button>
          <Button onClick={() => setSheet(true)}>{ts("components.openSheet")}</Button>
          <Button
            onClick={() =>
              toast({
                title: ts("components.toastTitle"),
                body: ts("components.toastBody"),
                tone: "success",
              })
            }
          >
            {ts("components.showToast")}
          </Button>
        </div>
        <Dialog
          open={dialog}
          onOpenChange={setDialog}
          title={ts("components.dialogTitle")}
          description={ts("components.dialogBody")}
          actions={
            <>
              <Button variant="quiet" onClick={() => setDialog(false)}>
                {ts("controls.cancel")}
              </Button>
              <Button variant="primary" onClick={() => setDialog(false)}>
                {ts("controls.confirm")}
              </Button>
            </>
          }
        >
          <div className="dialog-cards">
            <StaticCard id="knight" size="compact" />
            <StaticCard id="monopoly" size="compact" />
          </div>
        </Dialog>
        <Dialog
          variant="sheet"
          open={sheet}
          onOpenChange={setSheet}
          title={ts("components.sheetTitle")}
          actions={
            <Button variant="primary" onClick={() => setSheet(false)}>
              {ts("controls.confirm")}
            </Button>
          }
        >
          <div className="demo-column">
            <Stepper
              name={t("resource.grain")}
              value={1}
              max={2}
              icon={RESOURCE_ICONS.grain}
              onChange={() => {}}
            />
            <Stepper
              name={t("resource.wool")}
              value={1}
              max={2}
              icon={RESOURCE_ICONS.wool}
              onChange={() => {}}
            />
          </div>
        </Dialog>
      </Panel>

      <Panel title={ts("components.table")}>
        <div className="plates">
          <PlayerPlate
            name="Mara"
            color="crimson"
            points={7}
            resources={5}
            developments={2}
            knights={3}
            road={6}
            online
            active
            you
          />
          <PlayerPlate
            name="Ana"
            color="cobalt"
            points={5}
            resources={8}
            developments={1}
            knights={1}
            road={4}
            online
            host
          />
          <PlayerPlate
            name="Ben"
            color="amber"
            points={3}
            resources={2}
            developments={0}
            knights={0}
            road={2}
            online={false}
          />
          <PlayerPlate
            name="Cleo"
            color="ivory"
            points={4}
            resources={3}
            developments={3}
            knights={2}
            road={5}
            online
          />
        </div>
        <div className="demo-row">
          <TurnTimer seconds={48} total={60} />
          <TurnTimer seconds={7} total={60} />
          <TurnTimer seconds={30} total={60} paused />
        </div>
        <div className="chat-demo">
          <ChatBubble name="Ana" color="cobalt">
            {ts("components.chat1")}
          </ChatBubble>
          <ChatBubble name="Mara" color="crimson" own>
            {ts("components.chat2")}
          </ChatBubble>
          <ChatBubble name="" system>
            {ts("components.chat3")}
          </ChatBubble>
        </div>
      </Panel>

      <Panel title={ts("components.states")}>
        <div className="demo-grid">
          <EmptyState title={ts("components.emptyTitle")} body={ts("components.emptyBody")} />
          <Loading />
          <Skeleton lines={4} />
        </div>
      </Panel>
    </div>
  );
}
