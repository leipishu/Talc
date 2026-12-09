; Talc 安装器的「文件关联」开关。
;
; 为什么不用 bundle.fileAssociations：那条路在 Section Install 里无条件写注册表，
; 装完就没有反悔的余地，而且它写的是 exe 自带图标，换不了文件类型图标。
; 这里改成页面上一个复选框 + 自己的注册表写入；卸载时按同一批键清理，
; 不会留下一个指向已删除目录的 ProgID。
;
; 位置受限：Tauri 的 NSIS 模板只暴露了 NSIS_HOOK_PREFINISHPAGE 这一个页面钩子，
; 所以本页出现在「安装完成之后、点完成之前」。复选框默认勾上；/P 被动安装跳过本页，
; 不替用户做决定，但升级安装会沿用上一次的关联。
;
; 注册表布局必须与 talc-assoc（`src-tauri/crates/talc-assoc`）保持一致，
; 否则应用内「一键关联」与安装器的结果会对不上。

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Var TalcAssocCheckbox
Var TalcAssocState

!define TALC_PROGID "Talc.Markdown"
!define TALC_ICON "$INSTDIR\md-file-light.ico"

; 函数与页面都塞进宏里：钩子文件在模板的 !define 之前被 include，
; 那时 ${MAINBINARYNAME} 还不存在，只有等宏被插入时定义才齐全。
!macro TALC_ASSOC_PAGE

  Function TalcAssocShow
    ; /P：静默升级不弹页，保持现状
    ${If} $PassiveMode = 1
      Abort
    ${EndIf}

    ; $LANGUAGE 是 LCID；2052 = 简体中文，其余语言一律英文，
    ; 不为一句复选框文案再加一份语言文件。
    ${If} $LANGUAGE == 2052
      StrCpy $R0 "文件关联"
      StrCpy $R1 "把 Talc 设为 .md / .markdown 的打开方式"
      StrCpy $R2 "之后可以在 Talc 的设置里随时修改。Windows 可能还需要在「默认应用」里确认一次。"
    ${Else}
      StrCpy $R0 "File association"
      StrCpy $R1 "Open .md and .markdown files with Talc"
      StrCpy $R2 "You can change this later in Talc settings. Windows may still ask you to confirm in Default apps."
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "$R0" "$R1"

    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateCheckbox} 0 0 100% 12u "$R1"
    Pop $TalcAssocCheckbox
    ${NSD_SetState} $TalcAssocCheckbox ${BST_CHECKED}

    ${NSD_CreateLabel} 0 20u 100% 34u "$R2"
    Pop $0

    ; 安装已经跑完，回退没有意义：把「上一步」灰掉，避免重跑一遍复制
    GetDlgItem $0 $HWNDPARENT 3
    EnableWindow $0 0

    nsDialogs::Show
  FunctionEnd

  Function TalcAssocLeave
    ${NSD_GetState} $TalcAssocCheckbox $TalcAssocState
    ${If} $TalcAssocState == ${BST_CHECKED}
      Call TalcRegisterAssociations
    ${EndIf}
  FunctionEnd

  ; 注册（幂等）：ProgID、扩展名映射、打开方式列表、默认应用里的条目。
  Function TalcRegisterAssociations
    WriteRegStr SHCTX "Software\Classes\${TALC_PROGID}" "" "Markdown 文档"
    WriteRegStr SHCTX "Software\Classes\${TALC_PROGID}\DefaultIcon" "" "${TALC_ICON},0"
    WriteRegStr SHCTX "Software\Classes\${TALC_PROGID}\shell" "" "open"
    WriteRegStr SHCTX "Software\Classes\${TALC_PROGID}\shell\open" "" "使用 Talc 打开"
    WriteRegStr SHCTX "Software\Classes\${TALC_PROGID}\shell\open\command" "" '$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\"'

    WriteRegStr SHCTX "Software\Classes\.md" "" "${TALC_PROGID}"
    WriteRegStr SHCTX "Software\Classes\.md\OpenWithProgids" "${TALC_PROGID}" ""
    WriteRegStr SHCTX "Software\Classes\.markdown" "" "${TALC_PROGID}"
    WriteRegStr SHCTX "Software\Classes\.markdown\OpenWithProgids" "${TALC_PROGID}" ""

    WriteRegStr SHCTX "Software\Talc\Capabilities" "ApplicationName" "Talc"
    WriteRegStr SHCTX "Software\Talc\Capabilities" "ApplicationDescription" "Markdown 写作工作台"
    WriteRegStr SHCTX "Software\Talc\Capabilities\FileAssociations" ".md" "${TALC_PROGID}"
    WriteRegStr SHCTX "Software\Talc\Capabilities\FileAssociations" ".markdown" "${TALC_PROGID}"
    WriteRegStr SHCTX "Software\RegisteredApplications" "Talc" "Software\Talc\Capabilities"
  FunctionEnd

  Page custom TalcAssocShow TalcAssocLeave

!macroend

!macro NSIS_HOOK_PREFINISHPAGE
  !insertmacro TALC_ASSOC_PAGE
!macroend

; 升级安装：文件已经就位，把旧路径刷成新目录，别的什么都不动
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $0 SHCTX "Software\Classes\${TALC_PROGID}\shell\open\command" ""
  ${If} $0 != ""
    Call TalcRegisterAssociations
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey SHCTX "Software\Classes\${TALC_PROGID}"

  ; 只清还指向我们的扩展名：用户后来在系统设置里改过的关联不要碰
  ReadRegStr $0 SHCTX "Software\Classes\.md" ""
  ${If} $0 == "${TALC_PROGID}"
    DeleteRegValue SHCTX "Software\Classes\.md" ""
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\.md\OpenWithProgids" "${TALC_PROGID}"

  ReadRegStr $0 SHCTX "Software\Classes\.markdown" ""
  ${If} $0 == "${TALC_PROGID}"
    DeleteRegValue SHCTX "Software\Classes\.markdown" ""
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\.markdown\OpenWithProgids" "${TALC_PROGID}"

  DeleteRegKey SHCTX "Software\Talc"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Talc"
!macroend
