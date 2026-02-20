import { TransportPlanImpl } from '../dist/plans/TransportPlanImpl.js'

// Suppress unhandled rejection from shutdown/cancel
process.on('unhandledRejection', (reason, promise) => {
  if (reason instanceof Error && (reason.message === 'Shutdown' || reason.message === 'Invite cancelled')) {
    // Expected - ignore
    return
  }
  // Re-throw other rejections
  console.error('Unhandled Rejection:', reason)
  process.exit(1)
})

async function testCreateInvite() {
  console.log('Test: createWebRTCInvite generates URL')

  const plan = new TransportPlanImpl()

  try {
    const result = await plan.createWebRTCInvite()

    if (!result.url) {
      throw new Error('No URL generated')
    }
    if (!result.sessionId) {
      throw new Error('No session ID')
    }
    if (typeof result.completeWithAnswer !== 'function') {
      throw new Error('Missing completeWithAnswer function')
    }
    if (typeof result.cancel !== 'function') {
      throw new Error('Missing cancel function')
    }

    console.log('  URL:', result.url.substring(0, 50) + '...')
    console.log('  Session:', result.sessionId.substring(0, 16) + '...')
    console.log('  PASS')

    // Cleanup - shutdown will clean up pending invites
    await plan.shutdown()
  } catch (err) {
    console.error('  FAIL:', err.message)
    await plan.shutdown()
    process.exit(1)
  }
}

async function main() {
  console.log('TransportPlan Tests\n')
  await testCreateInvite()
  console.log('\nAll tests passed!')

  // Exit cleanly to avoid wrtc native cleanup crash
  process.exit(0)
}

main().catch(err => {
  console.error('Test failed:', err)
  process.exit(1)
})
