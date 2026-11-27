import type { CertFile, DataEndpoint, Status, WhoAmI } from '../api'
import { formatDateTime } from '../format'
import { Badge, Block, Card, Empty, Field, InfoBanner, Mono, PageShell } from './ui'

function certSummary(certs: CertFile[]) {
  const present = certs.filter((cert) => cert.exists && !cert.error).length
  return { present, total: certs.length }
}

export function OverviewPage({
  status,
  certs,
  me,
  endpoint,
  busy,
  error,
  onApply,
  onRefresh,
}: {
  status: Status
  certs: CertFile[]
  me: WhoAmI | null
  endpoint: DataEndpoint | null
  busy: boolean
  error: string
  onApply: () => void
  onRefresh: () => void
}) {
  const canApply = me?.can_apply === true
  const certsState = certSummary(certs)
  const blockers = status.lint.filter((finding) => finding.level === 'error')
  const warns = status.lint.filter((finding) => finding.level === 'warn')

  return (
    <PageShell
      title="总览"
      summary="WistIngest 是数据接收服务：数据面是上游 warp-parse（TCP + mTLS），控制面是本机 ctrl。这里回答三件事：数据面在不在跑、入口在哪、配置有没有通过安全 lint。"
      actions={
        <>
          <button type="button" className="button" onClick={onRefresh} disabled={busy}>
            刷新
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={onApply}
            disabled={busy || !canApply}
            title={canApply ? '渲染 → wproj check → 原子替换 → 重启数据面' : '需要 admin 令牌'}
          >
            应用配置并重启
          </button>
        </>
      }
    >
      <Block wide>
        <div className="metrics">
          <div className="metric">
            <span className="metric__label">数据面容器</span>
            <span className="metric__value metric__value--mono">{status.container}</span>
            <span className="metric__hint">
              {status.listen}:{status.port} · framing={status.framing}
            </span>
          </div>
          <div className="metric">
            <span className="metric__label">数据面入口</span>
            <span className={`metric__value metric__value--small${endpoint?.wildcard ? ' metric__value--warn' : ''}`}>
              {endpoint ? `${endpoint.host}:${endpoint.port}` : '—'}
            </span>
            <span className="metric__hint">
              {endpoint
                ? endpoint.wildcard
                  ? '通配地址：对端连不上，先配 [ctrl.link] advertise'
                  : `mTLS · ${endpoint.framing}`
                : '未取到入口'}
            </span>
          </div>
          <div className="metric">
            <span className="metric__label">身份文件</span>
            <span className={`metric__value${certsState.present !== certsState.total ? ' metric__value--warn' : ''}`}>
              {certsState.present}
              <span className="metric__unit">/ {certsState.total}</span>
            </span>
            <span className="metric__hint">{certsState.present === certsState.total ? '证书与私钥齐全' : '有缺失或不可读'}</span>
          </div>
          <div className="metric">
            <span className="metric__label">上次生效</span>
            <span className="metric__value metric__value--small">
              {status.state ? formatDateTime(status.state.applied_at) : '未生效过'}
            </span>
            <span className="metric__hint">
              {status.state
                ? `revision ${status.state.revision.slice(0, 12)} · restart=${String(status.state.restarted)}`
                : '点「应用配置并重启」生成第一版'}
            </span>
          </div>
        </div>
      </Block>

      {error ? (
        <Block wide>
          <div className="banner banner--crit" role="alert">
            {error}
          </div>
        </Block>
      ) : null}

      <Block wide>
        <div className="grid grid--2">
          <Card
            title="运行状态"
            subtitle="配置里的字段原样回显；不在这里做推断。"
            aside={<Badge tone="blue">{status.scope}</Badge>}
          >
            <div className="kv">
              <Field label="监听">
                <Mono>
                  {status.listen}:{status.port}
                </Mono>
              </Field>
              <Field label="分帧">
                <Mono>{status.framing}</Mono>
              </Field>
              <Field label="工作根">
                <Mono title={status.work_root}>{status.work_root}</Mono>
              </Field>
              <Field label="管理面 TLS">
                {status.tls ? (
                  <span>
                    <Mono>{status.tls.cert_file}</Mono>
                    <span className="muted"> · {status.tls.mtls ? 'mTLS' : '单向 TLS'}</span>
                  </span>
                ) : (
                  <span className="text-warn">未启用（仅允许回环监听）</span>
                )}
              </Field>
              <Field label="上次生效">
                {status.state ? (
                  <span>
                    {formatDateTime(status.state.applied_at)} · 已校验={String(status.state.checked)} · 已重启=
                    {String(status.state.restarted)}
                  </span>
                ) : (
                  <span className="muted">（未生效过）</span>
                )}
              </Field>
              <Field label="数据面入口">
                {endpoint ? (
                  <span>
                    <Mono>
                      {endpoint.host}:{endpoint.port}
                    </Mono>
                    <span className="muted"> · mTLS · {endpoint.framing}</span>
                    {!endpoint.configured ? (
                      <span className="text-warn"> · 由 bind:port 推导，建议配 [ctrl.link] advertise</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </Field>
            </div>

            {!status.tls ? (
              <InfoBanner tone="warn">
                管理面没有 TLS：Bearer 令牌会明文传输，只应绑回环。站点配置里补 <Mono>[ctrl.tls]</Mono>。
              </InfoBanner>
            ) : null}
            {!canApply ? (
              <InfoBanner>
                当前是只读令牌（viewer）：可以查看状态、授权台账与配置，但不能下发配置或重启数据面。
              </InfoBanner>
            ) : null}
          </Card>

          <Card
            title="安全 lint"
            subtitle="error 会阻止 apply；warn 只是提醒。"
            aside={
              blockers.length > 0 ? (
                <Badge tone="red">{blockers.length} 个阻塞项</Badge>
              ) : (
                <Badge tone="green">无阻塞项</Badge>
              )
            }
          >
            {status.lint.length === 0 ? (
              <Empty title="没有发现任何问题" hint="配置通过了全部静态检查（证书映射、framing、鉴权等）。" />
            ) : (
              <ul className="findings">
                {status.lint.map((finding) => (
                  <li key={`${finding.level}-${finding.code}`} className={`finding finding--${finding.level}`}>
                    <span className={`finding__level finding__level--${finding.level}`}>
                      {finding.level === 'error' ? 'ERROR' : 'WARN'}
                    </span>
                    <span className="finding__code">{finding.code}</span>
                    <span className="finding__message">{finding.message}</span>
                  </li>
                ))}
              </ul>
            )}
            {warns.length > 0 && blockers.length === 0 ? (
              <p className="muted small">共 {warns.length} 条提醒，不阻止 apply。</p>
            ) : null}
          </Card>
        </div>
      </Block>
    </PageShell>
  )
}
