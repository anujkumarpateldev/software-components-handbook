// Removes the trailing "-" that rehype-slug leaves when a heading ends with a
// component such as <Level />, so "## TL;DR <Level />" gets id "tldr".
export default function rehypeTrimIds() {
  const walk = (node) => {
    if (node.type === 'element' && node.properties && typeof node.properties.id === 'string') {
      node.properties.id = node.properties.id.replace(/-+$/, '');
    }
    (node.children || []).forEach(walk);
  };
  return (tree) => walk(tree);
}
