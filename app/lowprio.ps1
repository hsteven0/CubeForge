# Runs a command at low priority on 6 of the 12 CPU threads, so audio keeps running smoothly.
# Child processes inherit both settings. Rust downloads stay on B:.
$self = [Diagnostics.Process]::GetCurrentProcess()
$self.PriorityClass = 'Idle'
$self.ProcessorAffinity = 0xFC0
$env:CARGO_HOME = Join-Path $PSScriptRoot '.cargo-home'
$env:CARGO_BUILD_JOBS = '6'
# Without this, the finished .exe has the folders of this PC in it.
$env:RUSTFLAGS = "--remap-path-prefix=$PSScriptRoot=CubeForge"
$command, $rest = $args
& $command @rest
exit $LASTEXITCODE
