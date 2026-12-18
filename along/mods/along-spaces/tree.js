// The Spaces list tree: one measuring system for the whole hierarchy.
// 8px grid — every node's icon sits in an 18px slot, each level indents by
// 24px, so a child's vertical rail lands on its parent's icon centre and
// every horizontal stub is the same length.

export const TREE = {
  pad: 8,         // list side padding
  step: 24,       // indent per level (also rail-to-child distance)
  gap: 8,         // icon slot -> name
  iconBox: 18,    // icon slot for every node (space avatar, branch, agent, sub-agent)
  icon: 14,       // glyph size inside a slot
  rowH: 24,       // agent / sub-agent row height
  spaceH: 30,     // space row height
  radius: 6,      // agent / sub-agent row corner radius
  spaceRadius: 8, // space row corner radius
  text: 12,       // agent / sub-agent name size
  status: 14,     // status-mark slot
  line: 2,        // tree stroke width, px
};

export const ROOT_X = TREE.pad * 2;                       // first icon slot, inside the padded space row
export const levelX = (level) => ROOT_X + level * TREE.step; // icon-slot left edge at a tree level
export const railOffset = -(TREE.step - TREE.iconBox / 2);   // parent icon centre, from a child row's box left
export const stubWidth = TREE.step - TREE.iconBox / 2;       // rail centre -> child icon slot
// A stroke is centred on the parent icon centre, so its box starts half a
// stroke to the left of the centre line; the stub starts there too and runs
// to the child's icon slot, which keeps the corner square.
export const strokeLeft = railOffset - TREE.line / 2;
export const stubSpan = stubWidth + TREE.line / 2;
// Vertical column x (from the row box left) for column `index` of `columns`
// in a flat sub-agent list: the last column is the row's own branch, the
// earlier ones are rails of ancestors that still have siblings below.
export const subRailX = (columns, index) => TREE.iconBox / 2 - TREE.step * (columns - index);
export const subRailLeft = (columns, index) => subRailX(columns, index) - TREE.line / 2;
