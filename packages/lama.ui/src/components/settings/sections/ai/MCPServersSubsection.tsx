import { useState, useEffect } from 'react';
import { Code, Plus, RefreshCw } from 'lucide-react';
import { SettingsSection } from '../../SettingsSection';
import { Button } from '../../../ui/button';
import { Badge } from '../../../ui/badge';
import { usePlans } from '@refinio/ui.core';

interface MCPServer {
  name: string;
  status: 'running' | 'stopped' | 'error';
  tools: number;
  transport: string;
}

export function MCPServersSubsection() {
  const plans = usePlans();
  // MCP operations will be added to Plans interface
  const mcp = (plans as any).mcp;

  const [servers, setServers] = useState<MCPServer[]>([]);
  const [loading, setLoading] = useState(false);

  const loadServers = async () => {
    if (!mcp?.listServers) return;
    setLoading(true);
    try {
      const result = await mcp.listServers();
      setServers(result.servers || []);
    } catch (err) {
      console.error('[MCPServersSubsection] Failed to load servers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadServers();
  }, [mcp]);

  return (
    <SettingsSection
      id="mcp-servers"
      title="MCP Servers"
      description="Model Context Protocol tool integration"
      icon={<Code className="h-4 w-4" />}
      level={1}
    >
      <div className="space-y-4">
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={loadServers} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm">
            <Plus className="h-4 w-4 mr-2" />
            Add Server
          </Button>
        </div>

        {servers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No MCP servers configured.</p>
        ) : (
          <div className="space-y-2">
            {servers.map((server) => (
              <div
                key={server.name}
                className="flex items-center justify-between p-3 rounded-lg border"
              >
                <div>
                  <div className="font-medium">{server.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {server.tools} tools · {server.transport}
                  </div>
                </div>
                <Badge variant={server.status === 'running' ? 'default' : 'secondary'}>
                  {server.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
