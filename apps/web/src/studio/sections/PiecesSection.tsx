import { BoardDefs } from "../../board/Board.js";
import { useStudioMessages } from "../messages.js";
import { PieceShelf } from "../PieceShelf.js";

export function PiecesSection() {
  const ts = useStudioMessages();
  return (
    <div className="section-stack">
      <BoardDefs />
      <section className="panel pieces-panel" aria-labelledby="pieces-title">
        <h2 id="pieces-title" className="panel-title">
          {ts("section.pieces")}
        </h2>
        <p className="section-intro">{ts("pieces.intro")}</p>
        <PieceShelf />
      </section>
    </div>
  );
}
