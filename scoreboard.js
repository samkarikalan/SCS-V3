// The scoreboard will consume server-confirmed match assignments and scoring rules.
export function render(root) {
  root.innerHTML='<section class="panel"><span class="status">Development · Not connected</span><h2>Assigned matches</h2><p>The match assignment service is not connected yet. Scoring is not available in this version.</p></section>';
}
