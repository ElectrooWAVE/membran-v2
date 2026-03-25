import { useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';

export interface GraphData {
  nodes: Array<{ id: string; label: string; type: string; status?: string }>;
  edges: Array<{ source: string; target: string; relation: string }>;
}

interface GraphVisualizerProps {
  graphData: GraphData;
  onNodeClick: (nodeId: string) => void;
  onNodeDoubleClick: (nodeId: string) => void;
}

export default function GraphVisualizer({ graphData, onNodeClick, onNodeDoubleClick }: GraphVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const destroyedRef = useRef(false);
  const [hoveredNode, setHoveredNode] = useState<{ label: string; id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    destroyedRef.current = false;

    // Convert data to Cytoscape elements
    const elements: cytoscape.ElementDefinition[] = [
      ...graphData.nodes.map((n) => {
        // Compute degree to identify hubs
        const degree = graphData.edges.filter(e => e.source === n.id || e.target === n.id).length;
        const isHub = degree >= 3; // Basic definition of a hub

        let baseSize = 25;
        if (n.type === 'type.goal') baseSize = 40;
        else if (n.type === 'type.screen-time') baseSize = 30;
        else if (n.type === 'type.simulation') baseSize = 35;

        const size = isHub ? baseSize * 1.5 : baseSize;

        return {
          data: { ...n, isHub, size },
        };
      }),
      ...graphData.edges.map((e) => ({
        data: {
          id: `${e.source}-${e.target}-${e.relation}`,
          source: e.source,
          target: e.target,
          relation: e.relation,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: [
        {
          selector: 'node',
          style: {
            'label': (ele: any) => { 
                const l = ele.data('label') || ''; 
                return l.length > 30 ? l.substring(0, 30) + '...' : l; 
            },
            'color': '#fff',
            'font-size': '12px',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            'text-outline-width': 2,
            'text-outline-color': '#09090b', /* zinc-950 */
            'border-width': 1,
            'border-color': 'rgba(255,255,255,0.1)',
          },
        },
        // Goal Nodes
        {
          selector: 'node[type="type.goal"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': (ele) => {
              const status = ele.data('status');
              if (status === 'completed') return '#10b981'; // zinc emerald
              if (status === 'missed') return '#ef4444'; // zinc red
              return '#52525b'; // zinc-600
            },
          },
        },
        // Screen Time Nodes
        {
          selector: 'node[type="type.screen-time"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': '#f59e0b', // zinc amber
          },
        },
        // Simulation Nodes
        {
          selector: 'node[type="type.simulation"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': '#8b5cf6', // simple purple
            'border-width': 2,
            'border-color': 'rgba(255,255,255,0.2)',
          },
        },
        // Outcome Nodes
        {
          selector: 'node[type="type.outcome"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': '#60A5FA', // Blue
          },
        },
        // Hub Highlighting
        {
          selector: 'node[?isHub]',
          style: {
            'border-color': '#ffffff',
            'border-width': 2,
          } as any, 
        },
        // Edges
        {
          selector: 'edge',
          style: {
            'width': 1.5,
            'line-color': '#27272a', /* zinc-800 */
            'target-arrow-color': '#27272a',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'opacity': 0.8,
          },
        },
      ],
      layout: {
        name: 'cose',
        padding: 40,
        nodeRepulsion: () => 6000,
        idealEdgeLength: () => 80,
        nodeOverlap: 20,
        animate: true,
        animationDuration: 500,
      },
      wheelSensitivity: 0.1, // Smoother zoom
    });

    // ── Interactions ─────────────────────────────────────────

    let clickTimer: ReturnType<typeof setTimeout>;

    cy.on('tap', 'node', (evt) => {
      const node = evt.target;
      const id = node.data('id');

      // Detect double click manually
      if (clickTimer) {
        clearTimeout(clickTimer);
        onNodeDoubleClick(id);
      } else {
        clickTimer = setTimeout(() => {
          onNodeClick(id);
        }, 250);
      }
    });

    cy.on('mouseover', 'node', (evt) => {
      if (destroyedRef.current) return;
      const node = evt.target;
      try {
        const boundingBox = node.renderedBoundingBox();
        setHoveredNode({
          id: node.data('id'),
          label: node.data('label'),
          x: boundingBox.x1 + (boundingBox.w / 2),
          y: boundingBox.y1 - 10,
        });
        document.body.style.cursor = 'pointer';
      } catch { /* node destroyed mid-hover */ }
    });

    cy.on('mouseout', 'node', () => {
      if (destroyedRef.current) return;
      setHoveredNode(null);
      document.body.style.cursor = 'default';
    });
    
    cy.on('pan zoom', () => {
      setHoveredNode(null);
    });

    cyRef.current = cy;

    return () => {
      destroyedRef.current = true;
      cy.destroy();
    };
  }, [graphData, onNodeClick, onNodeDoubleClick]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {graphData.nodes.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94A3B8' }}>
          <p>Log your first goal to start building your graph</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          style={{ width: '100%', height: '100%', backgroundColor: 'transparent' }}
        />
      )}

      {hoveredNode && (
        <div
          style={{
            position: 'absolute',
            left: hoveredNode.x,
            top: hoveredNode.y,
            transform: 'translate(-50%, -100%)',
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            color: '#F8FAFC',
            padding: '8px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            pointerEvents: 'none',
            zIndex: 10,
            whiteSpace: 'nowrap',
            border: '1px solid #334155',
            boxShadow: '0 4px 6px rgba(0,0,0,0.3)',
          }}
        >
          <strong>{hoveredNode.label}</strong>
          <br />
          <span style={{ color: '#94A3B8', fontSize: '10px' }}>ID: {hoveredNode.id}</span>
        </div>
      )}
    </div>
  );
}
