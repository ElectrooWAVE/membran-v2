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
        else if (n.type === 'type.simulation') baseSize = 36;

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
            'color': '#8892B0',
            'font-size': '10px',
            'font-family': 'JetBrains Mono, monospace',
            'text-valign': 'bottom',
            'text-margin-y': 6,
            'text-outline-width': 2,
            'text-outline-color': '#050508',
            'border-width': 2,
            'border-color': 'rgba(255,255,255,0.06)',
          },
        },
        // Goal Nodes
        {
          selector: 'node[type="type.goal"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': (ele: any) => {
              const status = ele.data('status');
              if (status === 'completed') return '#0D2018';
              if (status === 'missed') return '#200D12';
              return '#1C1F35';
            },
            'border-color': (ele: any) => {
              const status = ele.data('status');
              if (status === 'completed') return '#39FF6F';
              if (status === 'missed') return '#FF4567';
              return '#4D9FFF';
            },
            'color': (ele: any) => {
              const status = ele.data('status');
              if (status === 'completed') return '#39FF6F';
              if (status === 'missed') return '#FF4567';
              return '#8892B0';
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
            'background-color': '#1A1408',
            'border-color': '#FFB347',
            'border-width': 1.5,
            'color': '#8892B0',
          },
        },
        // Simulation Nodes
        {
          selector: 'node[type="type.simulation"]',
          style: {
            'shape': 'ellipse',
            'width': 'data(size)',
            'height': 'data(size)',
            'background-color': '#170F2A',
            'border-width': 2,
            'border-color': '#9B5CFF',
            'color': '#9B5CFF',
          },
        },
        // Outcome Nodes
        {
          selector: 'node[type="type.outcome"]',
          style: {
            'shape': 'ellipse',
            'width': 26,
            'height': 26,
            'background-color': '#0A1020',
            'border-width': 1,
            'border-color': '#4D9FFF',
            'color': '#4D9FFF',
          },
        },
        // Hub Highlighting
        {
          selector: 'node[?isHub]',
          style: {
            'border-width': 3,
          } as any, 
        },
        // You node (center)
        {
          selector: 'node[id="user"]',
          style: {
            'background-color': '#0F1120',
            'border-color': '#00F5E4',
            'border-width': 2.5,
            'width': 52,
            'height': 52,
            'color': '#00F5E4',
            'font-weight': 700,
          } as any,
        },
        // Edges
        {
          selector: 'edge',
          style: {
            'width': 0.75,
            'line-color': 'rgba(0,245,228,0.12)',
            'target-arrow-color': 'rgba(0,245,228,0.25)',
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#4A5478', fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', letterSpacing: '0.1em' }}>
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
            backgroundColor: 'rgba(15, 17, 32, 0.95)',
            color: '#E8EAF6',
            padding: '8px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            fontFamily: "'JetBrains Mono', monospace",
            pointerEvents: 'none',
            zIndex: 10,
            whiteSpace: 'nowrap',
            border: '1px solid rgba(0, 245, 228, 0.15)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4), 0 0 8px rgba(0,245,228,0.1)',
          }}
        >
          <strong>{hoveredNode.label}</strong>
          <br />
          <span style={{ color: '#4A5478', fontSize: '10px' }}>ID: {hoveredNode.id}</span>
        </div>
      )}
    </div>
  );
}
