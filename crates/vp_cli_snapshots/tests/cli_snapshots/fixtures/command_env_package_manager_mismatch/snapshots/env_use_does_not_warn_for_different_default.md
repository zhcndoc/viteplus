# env_use_does_not_warn_for_different_default

## `vp env default pnpm@10.18.0 --no-install`


## `vpt write-file package.json '{"name":"command-env-package-manager-mismatch","private":true}
'`


## `vp env use yarn@4.12.0 --no-install`

不同的备用管理器不会发出警告

```
export VP_YARN_VERSION=4.12.0
Using yarn <version> (resolved from 4.12.0)
```
